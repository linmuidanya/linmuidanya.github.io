# Writing help

To change a published item, open it and choose **Edit page**. To start a post, choose [Create new item](/write/). The new-item form puts the title and tags into the file for you. Use its **Content** box for the body.

## Edit the title and metadata

On an existing post, the lines between the first two `---` markers are its YAML *front matter*. Choose **Edit title** to select the current title. Change `description` to update the archive summary. Write the article below the second marker. Here is a complete example.

```markdown
---
title: "Matchings: a worked example"
description: A short proof using an alternating path.
tags: [research, graph-theory]
series: Graph theory notes
series_order: 1
---

## The claim

Let $M$ be a matching in a graph $G$.
```

Quote a title that contains a colon followed by a space. Tags can include your own topics. The tags `preprint` or `publication` list a post under [Publications & preprints](/publications/), and `library` lists it in the [Library](/resources/). Posts with the same `series` appear together in [Collections](/collections/), ordered by the number in `series_order`. Omit both series fields for a standalone post.

The optional `type: Preprint` displays “Preprint” above the article title. Add `reading_time: 8 min` to show a reading estimate. Set `comments: false` to close comments on one post. In the **Create new item** title box, type the formula between dollar signs, as in `Matchings in $G \cup H$`. In **Edit page**, use single quotes around the YAML title to keep backslashes literal. For example:

```yaml
title: 'Exact Anti-Ramsey Numbers for $kP_4 \cup tP_2$ via Matchings'
```

Keep the filename and any existing `permalink` when editing a published post. Its links, feed entry, and comment thread use that address. For [About](/), edit the headings and paragraphs directly.

## Add a talk or teaching record

In [Create new item](/write/), enter the title and body, then select `talk` or `lecture` for a presentation, or `teaching` for a course. For example, a teaching assistantship can use **MAT3280 · Probability Theory** as its title, `teaching` as its tag, and a sentence about the tutorials in its body. Enter the semester, such as **2026 Spring**, under **Item options → Academic term** to display it in the teaching list. The suggested filename includes the term so you can reuse the course title for another offering.

For a talk, put the abstract and materials links in the body. To show the event details in its heading, open **Edit page** on the published talk and add the venue and date inside its existing YAML header. The [ZJU Lean talk](/talks/lean-algorithm-verification-zju-2026/) uses these fields.

```yaml
venue: "AI4Math Summer School, Zhejiang University"
date_label: "19–20 July 2026"
event_date: "2026-07-19"
```

Talks appear under [Talks & lectures](/talks/) and on the [CV](/cv/). Courses also appear in [Teaching](/teaching/). Choose the title in any of these lists and use **Edit page** to update that record wherever it appears.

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
