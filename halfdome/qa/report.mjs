import { writeFileSync } from "node:fs";
import { join, relative } from "node:path";

const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
const escape = (value) => String(value ?? "").replace(/[&<>"]/g, (c) => ESCAPES[c]);

const STYLE = `
:root { color-scheme: light dark; --pass: #1f8a4c; --fail: #c62f2f; --line: #8884; }
body { font: 14px/1.45 -apple-system, BlinkMacSystemFont, sans-serif; margin: 32px auto; max-width: 1100px; padding: 0 20px; }
header { border-bottom: 1px solid var(--line); margin-bottom: 20px; padding-bottom: 12px; }
h1 { font-size: 22px; margin: 0 0 6px; }
.summary { font-size: 16px; font-weight: 600; }
.summary .bad { color: var(--fail); } .summary .good { color: var(--pass); }
.meta { color: #888; font-size: 12px; margin: 4px 0 0; word-break: break-all; }
section { border: 1px solid var(--line); border-left: 4px solid var(--pass); border-radius: 8px; margin: 0 0 14px; padding: 12px 16px; }
section.fail { border-left-color: var(--fail); }
h2 { align-items: baseline; display: flex; flex-wrap: wrap; font-size: 15px; gap: 8px; margin: 0 0 6px; }
.badge { border-radius: 4px; color: white; font-size: 11px; padding: 1px 6px; background: var(--pass); }
section.fail .badge { background: var(--fail); }
code { color: #888; font-size: 12px; } small { color: #888; font-weight: 400; }
p { margin: 0 0 8px; white-space: pre-wrap; }
.shots { display: flex; flex-wrap: wrap; gap: 10px; }
.shots img { border: 1px solid var(--line); border-radius: 6px; max-width: 520px; width: 100%; }
`;

export function writeReport(out, run) {
  writeFileSync(join(out, "results.json"), JSON.stringify(run, null, 2));
  const failed = run.results.filter((r) => r.status === "fail").length;
  const passed = run.results.length - failed;
  const sections = run.results
    .map((r) => {
      const shots = r.shots.map((s) => {
        const href = escape(relative(out, s));
        return `<a href="${href}"><img src="${href}" alt="${escape(`${r.name} snapshot`)}" loading="lazy"></a>`;
      });
      return `<section class="${r.status}">
  <h2><span class="badge">${r.status.toUpperCase()}</span>${escape(r.title)}<code>${escape(r.name)}</code><small>${r.ms} ms</small></h2>
  <p>${escape(r.error ?? r.evidence ?? "")}</p>
  <div class="shots">${shots.join("")}</div>
</section>`;
    })
    .join("\n");
  const summary = failed ? `<span class="bad">${failed} failed</span>, ${passed} passed` : `<span class="good">All ${passed} checks passed</span>`;
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Half Dome QA · ${escape(run.started)}</title><style>${STYLE}</style></head>
<body>
<header><h1>Half Dome QA</h1><div class="summary">${summary}</div>
<p class="meta">${escape(run.started)} · ${escape(run.commit)}<br>app ${escape(run.app)}<br>JS ${escape(run.js)}</p></header>
${sections}
</body></html>
`;
  const path = join(out, "report.html");
  writeFileSync(path, html);
  return path;
}
