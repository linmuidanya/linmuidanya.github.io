# linmuidanya.github.io

A small Jekyll personal site for writing, documents, and source code.

The [on-site writing guide](https://linmuidanya.github.io/help/) covers Markdown metadata, mathematics, file links, and publishing.

## Local preview

Install Ruby and Bundler, then run:

```sh
bundle install
ruby scripts/build_page_text.rb
ruby scripts/build_posts.rb
ruby scripts/build_resources.rb
bundle exec jekyll serve
```

Open `http://localhost:4000`.

## Edit the site title and menu

Open the site dashboard and choose **Homepage, menu and site title** to select the CV or About as the homepage, rename buttons, edit destinations, reorder links, and change the site title in browser tabs and the Atom feed. Preview your draft and review the settings before you publish. [Open site settings](https://linmuidanya.github.io/manage/settings/)

To use the same form against your own checkout, run the following from the repository with Python 3, Ruby and Git installed.

```sh
git pull --ff-only
python3 scripts/manage_settings.py
```

Open the local address it prints and choose **Save to checkout** when ready. This updates the working files. Review and publish them with your normal Git credentials.

```sh
git diff -- _data/blog.yml _data/navigation.yml
git commit --only -m "Update site title and menu" -- _data/blog.yml _data/navigation.yml
git push origin main
```

To bring a draft from the online form into your checkout, choose **Download Git patch** and run `git apply --check ~/Downloads/site-settings.patch` followed by `git apply ~/Downloads/site-settings.patch`. Then review, commit and push as above.

## The update workflow

Open [Manage site](https://linmuidanya.github.io/manage/) for the browser workflow.

- **Edit page** opens one Markdown file with its title and metadata at the top and its body below. Use `page-content/cv.md` for the CV and sidebar identity, `page-content/about-page.md` for About, and the other files in `page-content/` for the index and help pages. The Library guide lives in `resources/README.md`. [Edit CV](https://linmuidanya.github.io/cv/?edit=1) · [Edit About](https://linmuidanya.github.io/about/?edit=1)
- **Create new item** opens one Markdown document for a new post. Set `title`, `tags`, dates, and any other metadata in the YAML header. Write the article below and preview the whole document before publication. Posts are saved under `resources/posts/`. [Open the writer](https://linmuidanya.github.io/write/)
- **Manage published content** lets you search by title, filename, type, or tag. Choose **Edit** beside an item, or select one or more items and choose **Review deletion**. The review lists every source file, including an attachment’s companion Markdown when present. Confirm with **Delete selected files** to remove the whole selection in one commit. Selections persist while you filter. [Manage published content](https://linmuidanya.github.io/manage/#delete-content)
- **Upload files** lets you choose or drop documents, images, standalone Markdown and source code. Check the destination beside each filename, choose **Review upload**, then **Publish uploads**. One batch accepts up to 20 files and 8 MiB in total. The files appear in the Library after Pages rebuilds. [Upload files](https://linmuidanya.github.io/upload/)
- **Optional metadata:** put a same-named Markdown file beside a document, figure, or source file. Set `title`, `description`, `type`, and optional `tags`. Use `pinned: true` and optional `pin_weight` to pin items.
- **Other formats:** source files such as Lean, Python, Haskell, and C can be uploaded alone in `resources/source/`. A matching Markdown sidecar can describe an additional file type.

### Start a draft from Git

Use a filename slug, a title, and optional comma-separated tags. This example creates a research note about Lean.

```sh
git pull --ff-only
ruby scripts/new_content.rb induction-in-lean --title 'Induction in Lean' --tags 'research,lean'
# Write the item in resources/posts/induction-in-lean.md, then publish it.
git add resources/posts/induction-in-lean.md
git commit -m "Add notes on induction in Lean"
git push origin main
```

The command creates a local file and refuses to replace an existing filename. Use a new slug for each draft. To update published content, edit its existing file in place so links, feed entries, and discussions keep the same URL.

GitHub Pages rebuilds automatically when a commit reaches `main`. The Actions workflow generates post dates, resource previews and the catalogue before building Jekyll. Pages should use **GitHub Actions** in the repository settings.

Drafts stay in the browser until you review them. On your preprint or any published post, choose **Edit page**. The first lines of the Markdown contain the title, description, type and tags. Edit the value after `title:` to rename the paper. The preview shows the proposed heading with the article body and its math. Keep the existing `permalink:` to preserve the post URL and its discussion. Handwritten citations on About or in academic lists keep the wording you chose for those pages.

Choose **Review submission** to check the exact file and its contents. With the owner’s GitHub sign-in service configured, continue with GitHub and confirm publication under your account. While that service is unconfigured, the review screen accepts a fine-grained token for one submission. It sends the token directly to GitHub and clears the input. Uploads and deletions use the same review and authorization flow. If the site has changed since the selection, reload the updated site and review the files again. A successful commit triggers the Pages build. If another edit reached the file first, review the updated version before submitting. [Publisher setup](publisher/README.md)

## Post metadata

Each post is one Markdown file. The front matter below gives a talk a title, a chronological position and a date range for readers.

```yaml
---
title: 'A Lean proof of a matching bound'
description: Notes and slides from the talk.
type: Talk
tags: [talk, lean]
event_time: "2026-07-19/2026-07-20"
venue: Zhejiang University
---
```

The tag index includes topics from all posts. Each subject index has its own scope.

| Tags on a post | Where else the post appears |
| --- | --- |
| `blog` or `note` | Blog & notes |
| `talk` or `lecture` | Talks & lectures and CV |
| `teaching` | Teaching and CV |
| `publication` or `preprint` | Publications & preprints |

**Recent activity** on the CV and About, along with the Library, includes every published post, including untagged posts. The Library also lists uploaded files. An ordinary note can have just topic tags such as `lean`. For an academic item you also want to list as a blog, explicitly add `blog` or `note`.

Use `event_time` for a day, a timestamp, or an inclusive range. For example, `"2026-12-02"` displays **Dec 02, 2026**, and `"2026-07-19/2026-07-20"` displays **Jul 19–20, 2026**. Chronological lists use the start of the event. When only a course term is known, `2026 Spring` uses **Mar 01, 2026** and `2026 Fall` uses **Sep 01, 2026**. A post without an event or recognized semester uses its creation date.

Git automatically sets `created_time` from the first commit for the post and `modified_time` from its latest commit. Revising a July talk in December updates the modification time and keeps its position in July. The [metadata reference](https://linmuidanya.github.io/help/#post-metadata-reference) also covers authors, source links, summaries, series, reading time, comments and permalinks.

The current course website checkout is intentionally separate from this folder.

## Academic blog

The `homepage` value in `_data/blog.yml` selects `cv` or `about` for `/`. Named links such as `[Curriculum vitae](/cv/)` and `[About](/about/)` continue to reach those pages after a switch. The sidebar is configured in `_data/navigation.yml`.
The Blog & notes archive at `/notes/` links to ordered series at `/collections/`.
Use `series` and `series_order` in post front matter or in the browser writer.
The Library at `/resources/` links to the post tag index and the image gallery.
The Atom feed lives at `/feed.xml`.

Use `$x^2$` for inline mathematics and `$$…$$` for a displayed equation. **Markdown and LaTeX examples** in the editor shows LaTeX for multiline equations, matrices and references. Put literal TeX examples in fenced code blocks.

### Talks, lectures and teaching

Talks, lectures and courses are Markdown posts in `resources/posts/`. Set `tags` in the Markdown header to include `talk`, `lecture`, or `teaching`. For example, **MAT3280 · Probability Theory** with the `teaching` tag and **2026 Spring** as the `term` in the same header adds a course to `/teaching/` and `/cv/`. Those lists link to the same record. Open its title and choose **Edit page** to change the entry. Talks and lectures share the index at `/talks/` and the original `/lectures/` address. Use `event_time` for the talk’s date or range and `venue` for its location.

### Comments

Readers can read public comments and reply in the form on each post. On their first reply, GitHub authorizes Giscus and returns them to that page. Giscus remembers its own session in the reader’s browser. Authors moderate replies in the repository’s Discussions tab.

Each post uses its published pathname in the Announcements category. The main menu’s **Comments** page uses the General category and the fixed feedback term in `_data/comments.yml`. Keep both mappings stable so earlier replies remain attached. Giscus creates a discussion on the first comment or reaction. Edit the feedback page introduction in `page-content/comments.md`.

The repository has Discussions enabled and the Giscus app installed. Its public repository and category IDs are saved in `_data/comments.yml`. Set `comments: false` on a post to close its comments, or `enabled: false` in the configuration to close comments sitewide.
