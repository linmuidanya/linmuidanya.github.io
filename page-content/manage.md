---
title: "Manage site"
description: "Write, upload files, and manage published work."
---

Create and edit posts, manage files, or choose what visitors see on the homepage.

<!-- widget: manage-actions -->

## Edit a page

- [About](/about/?edit=1)
- [Curriculum vitae](/cv/?edit=1)
- [Publications and preprints](/publications/?edit=1)
- [Talks and lectures](/talks/?edit=1)
- [Teaching](/teaching/?edit=1)
- [Blog and notes](/notes/?edit=1)
- [Library](/resources/?edit=1)
- [Comments](/comments/?edit=1)

<!-- widget: published-content -->

<!-- widget: comment-moderation -->

## Publish from your terminal

In your site checkout, pull the latest version and create a Markdown draft. Use your own filename and title.

```sh
git pull --ff-only
ruby scripts/new_content.rb my-result --title "My result" --tags "note,research,lean"
```

Edit the new file, then publish it.

```sh
git add resources/posts/my-result.md
git commit -m "Add research note"
git push origin main
```
