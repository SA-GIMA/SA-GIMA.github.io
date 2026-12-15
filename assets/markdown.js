/* mdmini — 轻量 Markdown 渲染器（无依赖，index.html 与 letters.html 共用）
 *
 * 支持：
 *   块级：### 小标题、``` 代码块 ```、> 引用、- / 1. 列表（可缩进嵌套）、--- 分隔线、段落
 *   行内：**粗体**、*斜体*、~~删除线~~、`行内代码`、[文字](链接)
 *   段落内单个换行如实保留为 <br>
 * 安全：原文先做 HTML 转义；链接只放行普通地址，javascript: / data: 会被替换成 #
 */
(function (global) {
  'use strict';

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function safeUrl(u) {
    var t = String(u).trim();
    if (/^(javascript|data|vbscript):/i.test(t)) return '#';
    return t;
  }

  /* ---------- 行内 ---------- */
  function inline(src) {
    var codes = [];
    var s = String(src == null ? '' : src);
    // 1) 行内代码先占位，避免内部符号被当成 Markdown
    s = s.replace(/`([^`\n]+)`/g, function (m, code) {
      codes.push(code);
      return '\u0000' + (codes.length - 1) + '\u0000';
    });
    s = escapeHtml(s);
    // 2) 链接 [文字](地址)
    s = s.replace(/\[([^\]\n]+)\]\(([^)\s]+)\)/g, function (m, text, url) {
      return '<a href="' + safeUrl(url) + '" target="_blank" rel="noopener">' + text + '</a>';
    });
    // 3) 粗体、斜体、删除线
    s = s.replace(/\*\*([^\n]+?)\*\*/g, '<strong>$1</strong>');
    s = s.replace(/(^|[^*])\*([^*\n]+?)\*(?!\*)/g, '$1<em>$2</em>');
    s = s.replace(/~~([^~\n]+?)~~/g, '<del>$1</del>');
    // 4) 还原行内代码
    s = s.replace(/\u0000(\d+)\u0000/g, function (m, i) {
      return '<code>' + escapeHtml(codes[+i]) + '</code>';
    });
    return s;
  }

  function inlineLines(text) {
    return String(text).split('\n').map(inline).join('<br>');
  }

  /* ---------- 块级 ---------- */
  var RE = {
    fence: /^\s{0,3}(```|~~~)\s*([\w+#.-]*)\s*$/,
    hr: /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/,
    heading: /^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/,
    quote: /^\s{0,3}>\s?(.*)$/,
    list: /^(\s*)([-*+]|\d+[.)])\s+(.*)$/
  };

  function indentOf(line) {
    return line.match(/^\s*/)[0].replace(/\t/g, '  ').length;
  }

  function isBlockStart(line) {
    return RE.fence.test(line) || RE.hr.test(line) || RE.heading.test(line) ||
      RE.quote.test(line) || RE.list.test(line);
  }

  function parseList(lines, start) {
    var first = lines[start].match(RE.list);
    var base = indentOf(lines[start]);
    var ordered = /\d/.test(first[2]);
    var items = [];
    var cur = null;
    var i = start;

    while (i < lines.length) {
      var ln = lines[i];
      if (!ln.trim()) {
        var j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j >= lines.length) break;
        var mj = lines[j].match(RE.list);
        if (mj && indentOf(lines[j]) === base && (/\d/.test(mj[2])) === ordered) { i = j; continue; }
        if (cur && indentOf(lines[j]) > base) { i = j; continue; }
        break;
      }
      var ind = indentOf(ln);
      var m = ln.match(RE.list);
      if (m && ind === base && (/\d/.test(m[2])) === ordered) {
        cur = { text: m[3], extra: [] };
        items.push(cur);
        i++;
        continue;
      }
      if (m && ind > base && cur) {
        // 缩进子列表：去缩进后递归解析
        var sub = [];
        while (i < lines.length && lines[i].trim() && indentOf(lines[i]) > base) {
          sub.push(lines[i].replace(new RegExp('^[ \\t]{0,' + (base + 2) + '}'), ''));
          i++;
        }
        cur.extra.push(block(sub.join('\n')));
        continue;
      }
      if (cur && ind > base) { cur.text += '\n' + ln.trim(); i++; continue; }
      if (cur && !isBlockStart(ln)) { cur.text += '\n' + ln.trim(); i++; continue; }
      break;
    }

    var tag = ordered ? 'ol' : 'ul';
    var html = '<' + tag + '>' + items.map(function (it) {
      return '<li>' + inlineLines(it.text) + (it.extra.length ? it.extra.join('') : '') + '</li>';
    }).join('') + '</' + tag + '>';
    return { html: html, next: i };
  }

  function block(src) {
    var lines = String(src == null ? '' : src).replace(/\r\n?/g, '\n').split('\n');
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];
      var m;

      if (!line.trim()) { i++; continue; }

      // 代码块
      if ((m = line.match(RE.fence))) {
        var fence = m[1], lang = m[2] || '';
        var buf = [];
        i++;
        var closeRe = new RegExp('^\\s{0,3}' + fence + '\\s*$');
        while (i < lines.length && !closeRe.test(lines[i])) { buf.push(lines[i]); i++; }
        if (i < lines.length) i++;
        out.push('<pre><code' + (lang ? ' class="lang-' + escapeHtml(lang) + '"' : '') + '>' +
          escapeHtml(buf.join('\n')) + '</code></pre>');
        continue;
      }

      // 分隔线
      if (RE.hr.test(line)) { out.push('<hr>'); i++; continue; }

      // 标题
      if ((m = line.match(RE.heading))) {
        var lv = m[1].length;
        out.push('<h' + lv + '>' + inline(m[2]) + '</h' + lv + '>');
        i++;
        continue;
      }

      // 引用：连续的 > 行合并成一个引用块，块内空行分段
      if (RE.quote.test(line)) {
        var qbuf = [];
        while (i < lines.length && RE.quote.test(lines[i])) {
          qbuf.push(lines[i].match(RE.quote)[1]);
          i++;
        }
        var chunks = qbuf.join('\n').split(/\n\s*\n/)
          .map(function (c) { return c.replace(/^\n+|\n+$/g, ''); })
          .filter(function (c) { return c.trim(); });
        out.push('<blockquote>' + chunks.map(function (c) {
          return '<p>' + inlineLines(c) + '</p>';
        }).join('') + '</blockquote>');
        continue;
      }

      // 列表
      if (RE.list.test(line)) {
        var r = parseList(lines, i);
        out.push(r.html);
        i = r.next;
        continue;
      }

      // 段落：连续的非空、且不是其他块起始的行
      var pbuf = [];
      while (i < lines.length && lines[i].trim() && !isBlockStart(lines[i])) { pbuf.push(lines[i]); i++; }
      if (!pbuf.length) { i++; continue; }
      out.push('<p>' + inlineLines(pbuf.join('\n')) + '</p>');
    }

    return out.join('\n');
  }

  global.MD = { escapeHtml: escapeHtml, inline: inline, inlineLines: inlineLines, block: block };
})(typeof window !== 'undefined' ? window : globalThis);
