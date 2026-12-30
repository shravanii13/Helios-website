/**
 * One branded, table-based email layout (works in Gmail, Outlook, Apple Mail).
 * White body with asphalt text; yellow only as a bar and button background
 * (never yellow text on white). Images are PNG for Outlook.
 */
import { site } from "@data/site";
import { DEMO_MODE } from "@/lib/flags";
import { siteUrl } from "@/lib/links";

export type EmailBlock =
  | { kind: "p"; text: string }
  | { kind: "rows"; rows: [string, string][] }
  | { kind: "list"; items: string[] }
  | { kind: "note"; text: string }
  | { kind: "cta"; label: string; url: string };

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderEmail({ preheader, heading, blocks }: { preheader: string; heading: string; blocks: EmailBlock[] }): { html: string; text: string } {
  const body = blocks
    .map((b) => {
      switch (b.kind) {
        case "p":
          return `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:#0B0B0B">${esc(b.text)}</p>`;
        case "rows":
          return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-collapse:collapse">${b.rows
            .map(
              ([k, v]) =>
                `<tr><td style="padding:8px 0;border-bottom:1px solid #E5E2D8;font-size:13px;color:#5A5850;width:38%;vertical-align:top">${esc(k)}</td><td style="padding:8px 0;border-bottom:1px solid #E5E2D8;font-size:14px;color:#0B0B0B;font-weight:600">${esc(v)}</td></tr>`,
            )
            .join("")}</table>`;
        case "list":
          return `<ul style="margin:0 0 16px;padding-left:20px;font-size:14px;line-height:1.7;color:#0B0B0B">${b.items.map((i) => `<li>${esc(i)}</li>`).join("")}</ul>`;
        case "note":
          return `<p style="margin:0 0 16px;padding:10px 12px;border-left:4px solid #F5D000;background:#F7F5EE;font-size:13px;line-height:1.5;color:#3A3830">${esc(b.text)}</p>`;
        case "cta":
          return `<p style="margin:8px 0 24px"><a href="${esc(b.url)}" style="display:inline-block;background:#F5D000;color:#0B0B0B;text-decoration:none;font-weight:700;font-size:14px;letter-spacing:0.06em;text-transform:uppercase;padding:12px 22px">${esc(b.label)}</a></p>`;
      }
    })
    .join("\n");

  const demo = DEMO_MODE
    ? `<p style="margin:0 0 16px;padding:8px 12px;border:1px solid #A61E1E;color:#A61E1E;font-size:12px">Concept demo: this is not a real booking, order or sale.</p>`
    : "";

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${esc(heading)}</title></head>
<body style="margin:0;padding:0;background:#EDEBE4">
<span style="display:none;max-height:0;overflow:hidden">${esc(preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#EDEBE4"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;font-family:Arial,Helvetica,sans-serif">
<tr><td style="background:#0B0B0B;padding:16px 24px"><img src="${siteUrl("/brand/pdf/thr-bull.png")}" width="56" height="41" alt="Team Helios Racing" style="vertical-align:middle;border:0"> <span style="color:#F3F1EA;font-weight:800;font-style:italic;text-transform:uppercase;font-size:16px;vertical-align:middle;margin-left:8px">Team Helios Racing</span></td></tr>
<tr><td style="height:5px;background:#F5D000;font-size:0;line-height:0">&nbsp;</td></tr>
<tr><td style="padding:28px 24px 8px">
${demo}
<h1 style="margin:0 0 16px;font-size:24px;line-height:1.2;color:#0B0B0B;text-transform:uppercase;font-style:italic">${esc(heading)}</h1>
${body}
</td></tr>
<tr><td style="padding:16px 24px 24px;border-top:1px solid #E5E2D8;font-size:12px;line-height:1.6;color:#5A5850">
${esc(site.workshop.name)}, ${esc(site.workshop.lines.join(", "))}<br>
Questions? Reply to this email or write to <a href="mailto:${esc(site.email)}" style="color:#0B0B0B">${esc(site.email)}</a>.<br>
<a href="${siteUrl("/legal/privacy")}" style="color:#5A5850">Privacy</a>
</td></tr>
</table></td></tr></table></body></html>`;

  const text = [
    DEMO_MODE ? "[Concept demo: this is not a real booking, order or sale.]\n" : "",
    heading.toUpperCase(),
    "",
    ...blocks.map((b) => {
      switch (b.kind) {
        case "p":
        case "note":
          return b.text + "\n";
        case "rows":
          return b.rows.map(([k, v]) => `${k}: ${v}`).join("\n") + "\n";
        case "list":
          return b.items.map((i) => `- ${i}`).join("\n") + "\n";
        case "cta":
          return `${b.label}: ${b.url}\n`;
      }
    }),
    "--",
    `${site.workshop.name}, ${site.workshop.lines.join(", ")}`,
    site.email,
  ].join("\n");

  return { html, text };
}
