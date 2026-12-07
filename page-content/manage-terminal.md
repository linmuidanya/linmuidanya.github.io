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
