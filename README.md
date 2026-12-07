# linmuidanya.github.io

A small Jekyll personal site for writing, documents, and source code.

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

## The update workflow

Open [Manage site](https://linmuidanya.github.io/manage/) for the browser workflow.

- **Edit a page** on About, CV, the academic indexes, or another page. On About, the editor opens the entire page from `page-content/about-page.md`. Both `/` and `/about/` display this file. You can rearrange headings, paragraphs, lists and tables and preview them together. The CV and academic indexes have separate editable sections in `page-content/`. [Edit About](https://linmuidanya.github.io/?edit=1)
- **Create new item** opens the Markdown writer. Enter a title, write the item, and optionally add one or more comma-separated tags. You can use your own topic names. Preview the Markdown and math. Choose **Review submission** and then **Submit to GitHub** on the confirmation page. Each item is one post under `resources/posts/` and appears in Blog & notes. [Open the writer](https://linmuidanya.github.io/write/)
- **Manage published content:** search by title, filename, type, or tag and use the gray Edit control beside an item. Selections stay checked when you change the search. To delete in bulk, select the items at `/manage/#delete-content`, review the source files, and choose **Copy & continue to GitHub**. In **Delete selected content → Run workflow**, keep `main` selected, paste into **Selection**, and run it to confirm one deletion commit. Paired metadata files are included automatically. If the site has changed since your selection, reopen Manage after the latest deployment and select again.
- **Upload files** accepts existing documents, images, standalone Markdown, and source code. Supported files appear in the Library after the next build. [Open the attachment uploader](https://linmuidanya.github.io/upload/)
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

Drafts are saved in the browser. Typing, previewing, closing the editor and opening **Review submission** leave GitHub untouched. On the final screen, check the source file and authorize **Submit to GitHub** with a fine-grained personal access token limited to this repository with **Contents → Read and write**. The site sends the token directly to GitHub for that submission and never saves it. A successful commit triggers the Pages build. If a file changed after the draft started, compare the newer version and reapply the edit before submitting again. [GitHub token settings](https://github.com/settings/personal-access-tokens)

To reuse your working token, open **Use a password manager** on the review screen. **Verify & save token** checks the account with GitHub. Save the token in your password manager for `linmuidanya.github.io`. On later edits, use **Fill saved token** where your browser offers a credential chooser, or use your password manager’s AutoFill. Only **Submit to GitHub** creates a commit. You can forget the remembered username on the site and remove the saved token in your password manager.

You can also use your normal GitHub sign-in. On the review screen, copy the Markdown, open the linked GitHub editor, paste your draft, and choose **Commit changes**. If the site reports an unconfirmed submission, check the linked file history first.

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

All post tags appear in the tag index and as filters in Blog & notes. Some also place the post in another section.

| Tags on a post | Where else the post appears |
| --- | --- |
| `talk` or `lecture` | Talks & lectures |
| `publication` or `preprint` | Publications & preprints |
| `library` | Library |

For example, `tags: [research, library]` makes a research post discoverable in the Library at its original post URL. It can also carry a topic tag such as `lean`. If `type` or `reading_time` is omitted, the template uses `Note` and `5 min`.

Post creation time, latest modification time, and revision history come from Git automatically. You do not need to put a date in the filename.

The current course website checkout is intentionally separate from this folder.

## Academic blog

About is the homepage. In its Markdown, use `[Curriculum vitae](/cv/)` to link to the CV and `[Teaching](#teaching)` to jump to the Teaching heading. The sidebar is configured in `_data/navigation.yml`.
The Blog & notes archive at `/notes/` links to ordered series at `/collections/`.
Use `series` and `series_order` in post front matter or in the browser writer.
The Library at `/resources/` links to the post tag index and the image gallery.
The Atom feed lives at `/feed.xml`.

Use `$x^2$` for inline mathematics and `$$…$$` for a displayed equation. **Markdown and LaTeX examples** in the editor shows LaTeX for multiline equations, matrices and references. Put literal TeX examples in fenced code blocks.

### Publications, talks, and lectures

Use **Edit page** on About, CV, Publications, or Talks & lectures to edit the corresponding Markdown records. Talks and lectures share one list at `/talks/` and the original `/lectures/` address. Tagged posts appear under **Related posts** and retain their existing URLs. CV and Talks & lectures share the teaching table. About keeps its own copy that you can edit independently.

### Comments

The main menu’s **Comments** link opens `/comments/` for general site feedback. Its GitHub links and Giscus form use the General category and a fixed thread identity from `feedback` in `_data/comments.yml`. The prefilled first discussion includes the hidden SHA-1 marker that Giscus searches for. Keep that marker in the discussion body. The page introduction is editable in `page-content/comments.md`.

Discussions is enabled. Anyone can read public comments. To post or reply, readers sign in with their own GitHub account. GitHub remembers the session in that browser until it expires or the reader signs out. Each post links to its own discussion. To embed the reply form, install the Giscus GitHub app for this repository and run **Actions → Deploy site → Run workflow** on `main`. Readers authorize Giscus on their first embedded reply. The build resolves the IDs for the category in `_data/comments.yml`. Giscus threads use strict pathname matching, so keep published post URLs stable.

Use `comments: false` in a post’s front matter to close comments on that post, or `enabled: false` in `_data/comments.yml` to disable comments sitewide. IDs can also be supplied explicitly from the Giscus configurator.
