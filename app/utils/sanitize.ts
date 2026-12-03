/**
 * Small HTML sanitizer for admin-authored rich text rendered with v-html.
 * Removes script/style/iframe/object/embed/form tags, inline event handlers,
 * and javascript:/data: (non-image) URLs. Runs on server and client.
 */
export function sanitizeHtml(html: string | null | undefined): string {
  let out = String(html || '')
  out = out.replace(/<!--[\s\S]*?-->/g, '')
  out = out.replace(/<(script|style|iframe|object|embed|form|link|meta|base|svg|math)\b[\s\S]*?<\/\1\s*>/gi, '')
  out = out.replace(/<\/?(script|style|iframe|object|embed|form|link|meta|base|svg|math)\b[^>]*>/gi, '')
  out = out.replace(/\s(on[a-z]+|srcdoc|formaction)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  out = out.replace(/\s(href|src|xlink:href|action)\s*=\s*(["']?)\s*(javascript|vbscript|data(?!:image\/(png|jpe?g|gif|webp);))[^"'>\s]*\2/gi, ' $1="#"')
  return out
}
