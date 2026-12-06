# linmuidanya.github.io

A small Jekyll personal site for writing, documents, and source code.

## Local preview

Install Ruby and Bundler, then run:

```sh
bundle install
ruby scripts/build_posts.rb
ruby scripts/build_resources.rb
bundle exec jekyll serve
```

Open `http://localhost:4000`.

## The update workflow

Open [Manage site](https://linmuidanya.github.io/manage/) for the browser workflow.

- **Homepage:** use the form to preview changes to your name, affiliation, and bio, then submit through GitHub, or edit `_data/homepage.yml` directly. Edit `_data/scholar.yml` for research, citations, and teaching.
- **Writing:** choose a starter in Manage. Research notes appear in Blog & notes. Talk and preprint posts also appear under Related posts on their academic index. Library notes appear in the Library. The writer previews Markdown and MathJax, saves each starter’s draft in this browser, and opens GitHub for the commit. Set a distinct filename for each new item. Use **Reset draft** to start the same template again once you have published. Existing posts remain editable under **Published content**.
- **Manage published content:** search by title, filename, type, or tag and use the gray Edit control beside an item. Selections stay checked when you change the search. To delete in bulk, select the items at `/manage/#delete-content`, review the source files, and choose **Copy & continue to GitHub**. In **Delete selected content → Run workflow**, keep `main` selected, paste into **Selection**, and run it to confirm one deletion commit. Paired metadata files are included automatically. If the site has changed since your selection, reopen Manage after the latest deployment and select again.
- **Upload:** open `/upload/` to choose documents, images, Markdown, or source code. PDFs, supported images, and common source files appear automatically after a push. Standalone Markdown belongs in `resources/markdown/`.
- **Optional metadata:** put a same-named Markdown file beside a document, figure, or source file. Set `title`, `description`, `type`, and optional `tags`. Use `pinned: true` and optional `pin_weight` to pin items.
- **Other formats:** source files such as Lean, Python, Haskell, and C can be uploaded alone in `resources/source/`. A matching Markdown sidecar can describe an additional file type.

### Start a draft from Git

The browser writer and terminal use the same starters in `_data/publishing_templates.yml`. Edit that file to change starter text and defaults for future drafts. From the repository checkout:

```sh
git pull --ff-only
ruby scripts/new_content.rb --list
ruby scripts/new_content.rb talk seminar-on-lean --title "Seminar on Lean"
# Edit resources/posts/seminar-on-lean.md, then publish it.
git add resources/posts/seminar-on-lean.md
git commit -m "Add seminar on Lean"
git push origin main
```

The command creates a local file and refuses to replace an existing filename. Use a new slug for each draft. To update published content, edit its existing file in place so links, feed entries, and discussions keep the same URL.

GitHub Pages rebuilds automatically when a commit reaches `main`. The Actions workflow generates post dates, resource previews and the catalogue before building Jekyll. Pages should use **GitHub Actions** in the repository settings.

The site's browser editor saves a draft in local browser storage. It never asks for a GitHub token; GitHub performs authentication, editing, uploading and committing.

## Post metadata

The archive reads these optional front-matter fields:

```yaml
---
title: The title shown on the card and article page
description: A one-sentence summary for the archive
type: Essay
reading_time: 8 min
tags: [lean, mathematics]
---
```

Tags become filter buttons on the Writing page. If `type` or `reading_time` is omitted, the template uses `Note` and `5 min`.

Post creation time, latest modification time, and revision history come from Git automatically. You do not need to put a date in the filename.

The current course website checkout is intentionally separate from this folder.

## Academic blog

About is the homepage. The sidebar is configured in `_data/navigation.yml`.
The Blog & notes archive at `/notes/` links to ordered series at `/collections/`.
Use `series` and `series_order` in post front matter or in the browser writer.
The Library at `/resources/` links to the post tag index and the image gallery.
The Atom feed lives at `/feed.xml`.

Write inline math as `$x^2$` and display math between `$$` delimiters. The site
loads MathJax for rendering.

### Publications, talks, and lectures

Edit `papers` and `presentations` in `_data/scholar.yml`. A talk or lecture entry accepts `title`, `venue`, `date`, `url`, and `summary`. Talks and lectures share one chronological list at `/talks/` and the older `/lectures/` address. Teaching appointments appear in their own section. To list a blog post on an academic page, choose its academic category in the browser writer or add `category: talks` or `category: publications` to its front matter. Older posts tagged with the `lectures` category still appear with talks.

### Post comments

Discussions is enabled. Each post links to discussions about its permalink and lets readers start one on GitHub. To embed the reply form on the post, install the Giscus GitHub app for this repository and run **Actions → Deploy site → Run workflow** on `main`. The build resolves the IDs for the category in `_data/comments.yml`. Giscus threads use strict pathname matching, so keep published post URLs stable.

Use `comments: false` in a post’s front matter to close comments on that post, or `enabled: false` in `_data/comments.yml` to disable comments sitewide. IDs can also be supplied explicitly from the Giscus configurator.
