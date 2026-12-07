---
layout: default
title: Site notes
permalink: /resources/README/
---
# Updating the shelf

This folder is for files you want people to open directly.

## Create a new item

Choose **Create new item** on Manage to write a Markdown post. Use **Edit page** on any published page to edit its Markdown and preview equations. When ready, choose **Review submission**, then **Submit to GitHub**. Tags are optional. Enter one tag or several separated by commas, including your own topic names. Tag a post with `blog` or `note` for Blog & notes, with `talk` or `lecture` to list it in Talks & lectures, or with `publication` or `preprint` to list it in Publications & preprints. Every post appears in Recent activity and the Library at its published URL. [Open the writer](/write/)

You can also create `resources/posts/my-topic.md` directly. This example tags a note by topic.

```yaml
---
title: A useful title
description: One sentence for the archive page.
tags: [research, lean]
---
```

Write the post below the closing `---`, commit, and push. Set `event_time` to choose the date for readers and chronological lists. A two-day range uses one value, such as `"2026-07-19/2026-07-20"`. Git sets `created_time` and `modified_time` automatically. The filename does not need a date. [Writing help](/help/#choose-the-dates)

## Upload an attachment

Use **Upload files** for existing PDFs, images, standalone Markdown documents, or source files. Supported files appear in the Library automatically. For a custom title, description, or tags on a PDF, image, or source file, add an optional Markdown file with the same base name. [Open the attachment uploader](/upload/)

```text
resources/documents/lecture-notes.pdf
resources/documents/lecture-notes.md
```

For example, the accompanying Markdown file can contain:

```yaml
---
title: Lecture notes
description: Notes from the formal methods course.
type: PDF
tags: [lean, mathematics]
pinned: true
pin_weight: 10
---
```

Set `pinned: true` to keep a resource in the section at the top of the shelf. Lower `pin_weight` values appear first.

Use the same pattern in `resources/images/` or `resources/source/`. For a standalone Markdown document, put the file in `resources/markdown/` with its own front matter. The Pages workflow runs `scripts/build_resources.rb` before Jekyll, discovers files and their optional metadata, creates preview pages, and regenerates `_data/resources.yml`. You do not edit that generated file.

Clicking a resource opens its generated preview: PDFs are embedded, images are shown directly, source files are loaded into a readable code block, and Markdown is rendered as HTML. The site has no database and no upload service. Git is the source of truth, which means every update is reviewable and reversible.
