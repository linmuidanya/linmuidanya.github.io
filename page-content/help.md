# Writing help

To change a published item, open it and choose **Edit page**. To start a post, choose [Create new item](/write/). The new-item form puts the title and tags into the file for you. Use its **Content** box for the body.

## Rename the website or its menu

In **Manage site**, choose **Edit menu and site title**. Change a menu button’s text to rename it. Edit its destination to change where it takes readers. You can also add, remove, or reorder links. The website title appears in browser tabs and the Atom feed. Each page’s heading is edited on that page. [Open site settings](/manage/settings/)

Preview the changes while you type. The draft stays in this browser until you review and confirm publication. If you prefer your own Git checkout, choose **Download Git patch**, or run `python3 scripts/manage_settings.py` from the checkout to edit the files directly with the same form. [Local editing instructions](https://github.com/linmuidanya/linmuidanya.github.io#edit-the-site-title-and-menu)

## Add a jump link

Use a normal Markdown link. For example, `[Teaching assistantships](/teaching/)` opens another page. To jump to a section, use its heading anchor: `[Choose the dates](#choose-the-dates)` jumps to the “Choose the dates” heading on this page. Use the full page path with the anchor, such as `/help/#choose-the-dates`, when linking from another page.

The link lists on Talks & lectures, Blog & notes, and the homepage editor are editable Markdown blocks. Use **Edit page** and select the named links block to change its labels and destinations.

## Edit the title and metadata

On a published post, choose **Edit page** and open **Post details**. For a new post, choose [Create new item](/write/) and open **Item options**. Fill in the details you know. In an existing post you can also edit the YAML *front matter* between the two `---` lines. Both methods change the same Markdown file. The article begins below the second line.

## Choose the dates

| Field | What it means | How to set it |
| --- | --- | --- |
| `event_time` | When the activity happened. Recent activity and the archives sort by this date, newest first. | Choose a day, add a clock time for a timed event, or add an end date for a multi-day event. |
| `created_time` | When this post was first committed. | Git supplies it automatically. |
| `modified_time` | When the most recent change to this post was committed. | Git updates it automatically when you publish an edit. |

A preprint with `event_time: "2026-12-02"` displays **Dec 02, 2026**. For the ZJU talk, one field displays **Jul 19–20, 2026** and places it under Jul 19.

```yaml
event_time: "2026-07-19/2026-07-20"
```

For a timed event, enter the time in Shanghai time or write a quoted timestamp such as `"2026-07-19T09:30:00+08:00"`. For a course, you can enter just the academic term. `2026 Spring` uses **Mar 01, 2026** and `2026 Fall` uses **Sep 01, 2026**. An explicit event date takes precedence over the term. If you supply neither, the site uses the creation date. Editing the post keeps its public URL and comment thread.

## Post metadata reference

| Field | What readers see or what it controls |
| --- | --- |
| `title` | The heading and link text. In the writer, type inline math such as `Matchings in $G \cup H$`. In YAML, single quotes preserve LaTeX backslashes. |
| `description` | A short summary under the post title and in listings. |
| `type` | A label such as `Preprint`, `Talk`, or `Teaching assistantship`. Use `tags` to choose which indexes list the post. |
| `tags` | Use `blog` or `note` for Blog & notes, `preprint` or `publication` for Publications, `talk` or `lecture` for Talks & lectures, and `teaching` for Teaching. You can also add your own topics. Every post appears in Recent activity and the Library. |
| `term` | The academic semester displayed for a course, such as `2026 Fall`. It also supplies the event date when you omit one. |
| `authors` | Names in byline order. Separate names with semicolons in the form or use a list in YAML. |
| `source_url` | A link to a paper, slides, or other primary source. Use a full `https://` or `http://` address. Additional links can go in the body. |
| `venue` | The conference, school, or institution where the event took place. |
| `series`, `series_order` | Group posts under [Collections](/collections/). Use the same series name and a part number such as `1` or `2` for reading order. |
| `reading_time` | A reading estimate such as `8 min`. In raw YAML, `reading_time: null` hides the estimate. |
| `comments` | Uses the site’s comment setting by default. Set `comments: false` to close comments on one post. |
| Filename and `permalink` | The filename identifies the source in GitHub. An optional `permalink` sets the public path. Keep both stable once a post has links or comments. |

An ordinary note can have just topic tags such as `lean`. For a blog post about a paper or a talk, use the `blog` tag. A record tagged only `preprint` appears in Publications, even if its title mentions a blog. Tags let you explicitly list a post in more than one section.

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

For a talk, select `talk` or `lecture`, enter the venue and event date, and put the abstract and materials in the body. For a course, select `teaching` and enter a semester. For example, **MAT3280 · Probability Theory** with the term **2026 Spring** and the `teaching` tag appears in [Teaching](/teaching/) and the [CV](/cv/). The suggested filename includes the term so another course offering can have its own page.

## Link to a page or file

Use a public address beginning with `/` to make a link work from any page on this site. Here is how to link to the [published preprint](/publications/anti-ramsey-numbers-via-matchings/), the CV, or this section.

```markdown
[Read the preprint](/publications/anti-ramsey-numbers-via-matchings/)
[Curriculum vitae](/cv/)
[File instructions](/help/#link-to-a-page-or-file)
```

The [Library](/resources/) lists every published post and uploaded file. Use the tag index to browse a topic, or the gallery to browse images.

For an attachment, [upload the file](/upload/), then use the editor toolbar to insert a link, image, or PDF from the Library. You can also open the file’s card in the [Library](/resources/). Copy the address of the preview page to send a reader to the file and its notes. To link directly to a PDF or display an image inside a post, copy the destination of **Open original** on that preview. For a standalone Markdown note, use its Library preview address.

For example, if you upload `matching.pdf` under **Documents** and `matching.png` under **Images**, you can write:

```markdown
[Read the PDF with its notes](/resources/preview/documents-matching/)
[Download the PDF](/resources/documents/matching.pdf)
![A four-vertex graph with two blue matching edges](/resources/images/matching.png)
```

Replace these example filenames with yours. Copying the link from the Library also handles spaces and similarly named files. Use **Edit page** on an attachment preview to give it a title, description, or tags.

To pin a file in the Library, add `pinned: true` to the file’s metadata. To order several pinned files, give each a number such as `pin_weight: 10`. Lower numbers appear first.

## Upload or delete files

On [Upload files](/upload/), choose or drop files and check the destination beside each filename. The site can choose a folder by file type, or you can select one yourself. Choose **Review upload** to see the full list. Confirm with **Publish uploads**. The total limit is 8 MiB across up to 20 files per upload. To edit a file’s title or notes later, open its Library page and choose **Edit page**.

To delete posts or attachments, select them in [Manage published content](/manage/#delete-content) and choose **Review deletion**. The review lists the exact files that will be removed, including paired Markdown details. After checking the list, confirm with **Delete selected files**. The whole selection is removed in one commit. If another edit has reached GitHub first, reload the updated site and review your selection again.

On the live site, enter your fine-grained GitHub token only in the final review form. It needs **Contents → Read and write** for `linmuidanya.github.io`. The browser sends it directly to GitHub for that submission. Once the commit succeeds, the Pages build updates the public Library.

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
