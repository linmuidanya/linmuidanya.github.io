# Writing help

To change a published item, open it and choose **Edit page**. To start a post, choose [Create new item](/write/). The new-item form puts the title and tags into the file for you. Use its **Content** box for the body.

## Edit the title and metadata

On a published post, choose **Edit page** and open **Post details**. For a new post, choose [Create new item](/write/) and open **Item options**. Fill in the details you know. In an existing post you can also edit the YAML *front matter* between the two `---` lines. Both methods change the same Markdown file. The article begins below the second line.

## Choose the dates

| Field | What to enter | How the site uses it |
| --- | --- | --- |
| `event_time` | The day the talk took place, the paper was submitted, or the note belongs to. Add a clock time if it matters. | Places the post in chronological order. About and Blog & notes show the newest events first. |
| `date_label` | Optional wording such as `19–20 July 2026` for a two-day talk. | Displays that wording for readers. The post keeps its chronological position from `event_time`. |
| `modified_time` | An optional date and time for the post’s last substantive revision. | Sets the displayed modification date. Leave it empty to use the file’s latest Git revision automatically. |
| `term` | An academic semester such as `2026 Fall`. | Labels the teaching appointment and places it within that semester when an exact event date is unavailable. |

For the ZJU talk, these two lines put the record under July 19 while displaying the full two-day range:

```yaml
event_time: "2026-07-19"
date_label: "19–20 July 2026"
```

The date picker accepts a day on its own. For a timed event, use the clock picker or write a quoted timestamp such as `"2026-07-19T09:30:00+08:00"`. The site uses Shanghai time (UTC+8). For a note revised in December about a talk given in July, edit `modified_time` to record the revision and keep `event_time` in July.

Older posts can use `event_date` for the event and `updated_at` for the revision. With no event date or recognized semester, the site uses the post’s original publication date. Editing the event date preserves the published URL and its comment thread.

## Post metadata reference

| Field | What readers see or what it controls |
| --- | --- |
| `title` | The heading and link text. In the writer, type inline math such as `Matchings in $G \cup H$`. In YAML, single quotes preserve LaTeX backslashes. |
| `description` | A short summary under the post title and in listings. |
| `type` | A label such as `Preprint`, `Talk`, or `Teaching assistantship`. Use `tags` to choose which indexes list the post. |
| `tags` | Topics and sections. `preprint` or `publication` adds a paper to Publications, `talk` or `lecture` adds a talk to Talks & lectures, `teaching` adds a course to Teaching, and `library` adds an item to the Library. You can also add your own topics. |
| `authors` | Names in byline order. Separate names with semicolons in the form or use a list in YAML. |
| `source_url` | A link to a paper, slides, or other primary source. Use a full `https://` or `http://` address. Additional links can go in the body. |
| `venue` | The conference, school, or institution where the event took place. |
| `series`, `series_order` | Group posts under [Collections](/collections/). Use the same series name and a part number such as `1` or `2` for reading order. |
| `reading_time` | A reading estimate such as `8 min`. In raw YAML, `reading_time: null` hides the estimate. |
| `comments` | Uses the site’s comment setting by default. Set `comments: false` to close comments on one post. |
| Filename and `permalink` | The filename identifies the source in GitHub. An optional `permalink` sets the public path. Keep both stable once a post has links or comments. |

Here’s how a preprint can put its title, authors, arXiv link, and submission date in one file:

```markdown
---
title: 'Exact Anti-Ramsey Numbers $ k P_4 \cup t P_2 $ via Matchings'
type: Preprint
tags: [preprint, graph-theory]
authors: ["Ali Ghalavand", "Duo-Lei Wang"]
source_url: "https://arxiv.org/abs/2612.03588"
event_time: "2026-12-02"
---

Write the abstract or a note for readers here.
```

## Add a talk or teaching record

For a talk, select `talk` or `lecture`, enter the venue and event date, and put the abstract and materials in the body. For a course, select `teaching` and enter a semester. For example, **MAT3280 · Probability Theory** with the term **2026 Spring** and the `teaching` tag appears in [Teaching](/teaching/), [Talks & lectures](/talks/), and the [CV](/cv/). The suggested filename includes the term so another course offering can have its own page.

## Link to a page or file

Use a public address beginning with `/` to make a link work from any page on this site. Here is how to link to the [published preprint](/publications/anti-ramsey-numbers-via-matchings/), the CV, or this section.

```markdown
[Read the preprint](/publications/anti-ramsey-numbers-via-matchings/)
[Curriculum vitae](/cv/)
[File instructions](/help/#link-to-a-page-or-file)
```

For an attachment, [upload the file](/upload/), then use the editor toolbar to insert a link, image, or PDF from the Library. You can also open the file’s card in the [Library](/resources/). Copy the address of the preview page to send a reader to the file and its notes. To link directly to a PDF or display an image inside a post, copy the destination of **Open original** on that preview. For a standalone Markdown note, use its Library preview address.

For example, if you upload `matching.pdf` under **Documents** and `matching.png` under **Images**, you can write:

```markdown
[Read the PDF with its notes](/resources/preview/documents-matching/)
[Download the PDF](/resources/documents/matching.pdf)
![A four-vertex graph with two blue matching edges](/resources/images/matching.png)
```

Replace these example filenames with yours. Copying the link from the Library also handles spaces and similarly named files. Use **Edit page** on an attachment preview to give it a title, description, or tags.

To pin a file in the Library, add `pinned: true` to the file’s metadata. To order several pinned files, give each a number such as `pin_weight: 10`. Lower numbers appear first.

## Write mathematics

Inside a sentence, `$|M| = k$` renders as $|M| = k$. For a displayed equation, put the delimiters on separate lines.

```latex
$$
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}.
$$
```

The editor’s **Markdown and LaTeX examples** has a copyable matrix, aligned equations, and an equation reference. To share an Overleaf paper, download its PDF and upload it under **Documents**.

## Preview and publish

Use **Write** to focus on the Markdown, **Split** to see the source and its preview together, or **Preview** to read the result. Your browser keeps your draft while you edit. Use the review button to inspect the destination and file contents before confirming publication. After submitting, [check the latest Pages build](https://github.com/linmuidanya/linmuidanya.github.io/actions/workflows/pages.yml) and open the published page. To find an older item for editing or deletion, use [Manage site](/manage/#delete-content).
