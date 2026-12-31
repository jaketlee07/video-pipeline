// The Notion "Videos" table is the pipeline's control panel: each row is a video,
// its Status says which stage runs next, and its page body holds the brief and script.
import { loadEnv } from "./env.mjs";

const NOTION_VERSION = "2026-03-11";
// Statuses after checkpoint 1, where the scenes, narration, footage and render
// stages can run (and rerun, to fix something found at checkpoint 2).
export const APPROVED = ["Approved", "Rendering", "Review"];
const env = loadEnv();

// A dropped connection is tried again twice, a few seconds apart, so a blip at
// the end of a long render doesn't fail it.
const RETRIES = 2;

export async function notion(method, path, body) {
  let res;
  for (let attempt = 0; ; attempt++) {
    try {
      res = await fetch(`https://api.notion.com/v1/${path}`, {
        method,
        headers: {
          Authorization: `Bearer ${env.NOTION_TOKEN}`,
          "Notion-Version": NOTION_VERSION,
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
      });
      break;
    } catch (err) {
      if (attempt >= RETRIES) throw new Error(`Couldn't reach Notion (${err.cause?.code ?? err.message}).`);
      await new Promise((resolve) => setTimeout(resolve, 3000 * (attempt + 1)));
    }
  }
  const json = await res.json();
  if (!res.ok) throw new Error(`Notion ${method} ${path.split("?")[0]}: ${json.code}: ${json.message}`);
  return json;
}

const plain = (richText = []) => richText.map((t) => t.plain_text).join("");

export function slugify(text) {
  return text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/[\s_-]+/g, "-")
    .slice(0, 80);
}

// The fields the pipeline uses from a Videos row.
function readVideo(page) {
  const props = page.properties;
  const title = plain(props.Title?.title);
  return {
    id: page.id,
    url: page.url,
    title,
    slug: slugify(title),
    status: props.Status?.select?.name ?? null,
    subFormat: props["Sub-format"]?.select?.name ?? null,
    notes: plain(props.Notes?.rich_text),
  };
}

// Every row in the Videos table (up to 100), newest first, with the YouTube link
// from Notes where there is one.
export async function allVideos() {
  const { results } = await notion("POST", `data_sources/${env.NOTION_DATA_SOURCE_ID}/query`, {
    sorts: [{ timestamp: "created_time", direction: "descending" }],
    page_size: 100,
  });
  return results.map(readVideo).map((v) => ({ ...v, link: youtubeLink(v.notes) }));
}

// Ours is the "YouTube: <link>" line; any other link is a video that inspired the idea.
export const youtubeLink = (notes) => notes.match(/^\s*YouTube:\s*(https?:\/\/(?:youtu\.be|(?:www\.)?youtube\.com)\/\S+)/m)?.[1] ?? null;

// Videos already on YouTube (Status Published or Scheduled), with the link from
// their Notes, newest row first.
export async function publishedVideos() {
  const filter = { or: ["Published", "Scheduled"].map((name) => ({ property: "Status", select: { equals: name } })) };
  const { results } = await notion("POST", `data_sources/${env.NOTION_DATA_SOURCE_ID}/query`, {
    filter,
    sorts: [{ timestamp: "created_time", direction: "descending" }],
    page_size: 20,
  });
  return results.map(readVideo).map((v) => ({ ...v, link: youtubeLink(v.notes) }));
}

// Finds the row to work on: by page link or ID, by words in its title, or, with
// no argument, the only row whose Status is `status`.
export async function findVideo(arg, status) {
  const id = arg?.split(/[?#]/)[0].replace(/-/g, "").match(/[0-9a-f]{32}$/i)?.[0];
  if (id) return readVideo(await notion("GET", `pages/${id}`));

  const filter = arg
    ? { property: "Title", title: { contains: arg } }
    : { property: "Status", select: { equals: status } };
  const { results } = await notion("POST", `data_sources/${env.NOTION_DATA_SOURCE_ID}/query`, { filter, page_size: 10 });
  if (results.length === 1) return readVideo(results[0]);

  const where = arg ? `with "${arg}" in the title` : `with Status "${status}"`;
  if (!results.length) throw new Error(`No video ${where}.`);
  const titles = results.map((r) => `  - ${readVideo(r).title}`).join("\n");
  throw new Error(`${results.length} videos ${where}:\n${titles}\nName one, e.g. npm run <stage> -- "walmart"`);
}

export async function getMarkdown(pageId) {
  return (await notion("GET", `pages/${pageId}/markdown`)).markdown;
}

// Replaces the whole page body.
export async function setMarkdown(pageId, markdown) {
  await notion("PATCH", `pages/${pageId}/markdown`, {
    type: "replace_content",
    replace_content: { new_str: markdown },
  });
}

// Replaces exact snippets of the page body ({ from, to } pairs, as markdown).
// Returns Notion's warnings, e.g. for a snippet it couldn't find.
export async function editMarkdown(pageId, edits) {
  const res = await notion("PATCH", `pages/${pageId}/markdown`, {
    type: "update_content",
    update_content: { content_updates: edits.map(({ from, to }) => ({ old_str: from, new_str: to })) },
  });
  return res.warnings ?? [];
}

// Sets Status and/or text properties, e.g. { status: "Script Ready", text: { Brief: "..." } }.
export async function updateVideo(pageId, { status, text = {} }) {
  const properties = {};
  if (status) properties.Status = { select: { name: status } };
  for (const [name, value] of Object.entries(text)) {
    // Text properties take at most 100 pieces of 2,000 characters.
    const chunks = (value.match(/[\s\S]{1,2000}/g) ?? []).slice(0, 100);
    properties[name] = { rich_text: chunks.map((content) => ({ type: "text", text: { content } })) };
  }
  await notion("PATCH", `pages/${pageId}`, { properties });
}

// Splits a page body at its "## " headings into [{ name, body }] (raw markdown).
// Text before the first heading, if any, comes first with name null.
export function pageSections(markdown) {
  const sections = [{ name: null, lines: [] }];
  for (const line of markdown.split("\n")) {
    if (/^##\s/.test(line.trim())) sections.push({ name: line.trim().replace(/^##\s+/, ""), lines: [] });
    else sections.at(-1).lines.push(line);
  }
  return sections
    .map(({ name, lines }) => ({ name, body: lines.join("\n").trim() }))
    .filter((s) => s.name !== null || s.body.replace(/<empty-block\/>/g, "").trim());
}

// Returns the raw markdown under the first "## <name>" heading, up to the next "## " heading.
export function pageSection(markdown, name) {
  return pageSections(markdown).find((s) => s.name?.toLowerCase() === name.toLowerCase())?.body ?? null;
}

// The Pitch section as the later steps read it: the package for the angle picked,
// without the list of other angles, and without the material found unless asked.
// Older pitches, made before angles, pass through unchanged.
export function pitchForSteps(section, { material = false } = {}) {
  let text = section.replace(/^#{3,4}\s*Angles\s*$[\s\S]*?(?=^#{3,4}\s)/m, "");
  if (!material) text = text.split(/^#{3,4}\s*Material found/m)[0];
  return text.trim();
}

// The exact text of a "## <name>" section in the page's markdown, heading included,
// up to the next "## " heading, or null.
function sectionText(markdown, name) {
  const lines = markdown.split("\n");
  const start = lines.findIndex((l) => l.trim().toLowerCase() === `## ${name.toLowerCase()}`);
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^##\s/.test(l.trim()));
  if (end < 0) end = lines.length;
  return lines.slice(start, end).join("\n").replace(/\s+$/, "");
}

// Writes one "## <name>" section without touching the rest of the page: replaces
// it where it is, or adds it after the first of `after` that the page has, or at
// the top.
export async function setSection(pageId, name, body, { after = [] } = {}) {
  const markdown = await getMarkdown(pageId);
  const fresh = `## ${name}\n\n${body.trim()}`;
  const current = sectionText(markdown, name);
  if (current) return editMarkdown(pageId, [{ from: current, to: fresh }]);
  for (const other of after) {
    const anchor = sectionText(markdown, other);
    if (anchor) return editMarkdown(pageId, [{ from: anchor, to: `${anchor}\n\n${fresh}` }]);
  }
  const rest = markdown.replace(/<empty-block\/>/g, "").trim();
  return setMarkdown(pageId, rest ? `${fresh}\n\n${markdown}` : fresh);
}

// Notion's markdown escapes punctuation (\$, \[, \~); this undoes it.
export const unescapeMarkdown = (text) => text.replace(/\\([\\`*_{}[\]()#+\-.!$~|<>&"'])/g, "$1");
