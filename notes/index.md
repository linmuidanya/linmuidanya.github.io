---
layout: default
title: Blog & notes
description: Notes on mathematics, programming, and formal methods.
permalink: /notes/
---
<section class="shell page-intro">
  {% include page-block.html id="notes" %}
  <nav class="section-links" aria-label="Browse writing">
    <a href="{{ '/write/' | relative_url }}">Create new item</a>
    <a href="{{ '/collections/' | relative_url }}">Notes collections</a>
    <a href="{{ '/tags/' | relative_url }}">Tag index</a>
  </nav>
</section>

{% assign tag_groups = site.tags | sort %}
<section class="shell writing-archive" data-post-filter-root>
  {% include page-block.html id="notes-archive" label="Archive heading" %}
  <div class="filter-bar" aria-label="Filter writing by tag" data-post-filter>
    <span class="filter-label">Filter</span>
    <button class="filter-button is-active" type="button" data-filter="all" aria-pressed="true">All notes</button>
    {% for group in tag_groups %}{% assign tag = group[0] %}<button class="filter-button" type="button" data-filter="{{ tag | slugify }}" aria-pressed="false">{{ tag | escape }}</button>{% endfor %}
  </div>
  <div class="archive-entries">
  {% assign event_posts = site.posts | sort: 'event_sort_key' %}
  {% for post in event_posts %}
    {% capture tag_values %}{% for tag in post.tags %}{{ tag | slugify }} {% endfor %}{% endcapture %}
    <article class="math-blog-entry" data-post-card data-tags="{{ tag_values | strip }}">
      {% include event-time.html post=post %}
      <div>
        <h3><a href="{{ post.url | relative_url }}">{{ post.title | escape }}</a></h3>
        <p>{{ post.description | default: post.excerpt | strip_html | truncate: 160 | escape }}</p>
        <div class="entry-links">
          <span>{{ post.type | default: "Note" | escape }}{% if post.term and post.term != post.event_label %} · {{ post.term | escape }}{% endif %}</span>
          {% for tag in post.tags %}<a href="{{ '/tags/' | relative_url }}#{{ tag | slugify }}">{{ tag | escape }}</a>{% endfor %}
          {% include comments.html post=post link=true %}
        </div>
      </div>
    </article>
  {% else %}
    <p class="empty-state">No notes yet.</p>
  {% endfor %}
  </div>
  <p class="empty-state filter-empty" data-filter-empty hidden>No notes use that tag yet.</p>
</section>
