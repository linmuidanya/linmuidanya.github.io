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
    <a href="{{ '/collections/' | relative_url }}">All series and collections</a>
    <a href="{{ '/tags/' | relative_url }}">Tag index</a>
  </nav>
</section>

{% assign blog_labels = 'blog,blogs,note,notes' | split: ',' %}
{% assign blog_types = 'blog,blogs,blog post,blog posts,note,notes,research note,research notes' | split: ',' %}
{% assign academic_labels = 'publication,publications,preprint,preprints,talk,talks,lecture,lectures,teaching' | split: ',' %}
{% assign blog_posts = '' | split: ',' %}
{% assign blog_tags = '' | split: ',' %}
{% for post in site.posts %}
  {% assign explicit_blog = false %}
  {% assign academic = false %}
  {% assign labels = post.tags | concat: post.categories %}
  {% for label in labels %}
    {% assign key = label | strip | downcase %}
    {% if blog_labels contains key %}{% assign explicit_blog = true %}{% endif %}
    {% if academic_labels contains key %}{% assign academic = true %}{% endif %}
  {% endfor %}
  {% assign type = post.type | default: 'Note' | strip | downcase %}
  {% assign include_post = explicit_blog %}
  {% unless academic %}{% if blog_types contains type %}{% assign include_post = true %}{% endif %}{% endunless %}
  {% if include_post %}
    {% assign blog_posts = blog_posts | push: post %}
    {% assign blog_tags = blog_tags | concat: post.tags %}
  {% endif %}
{% endfor %}
{% assign blog_posts = blog_posts | sort: 'event_sort_key' %}
{% assign blog_tags = blog_tags | uniq | sort_natural %}
<section class="shell writing-archive" data-post-filter-root>
  {% include page-block.html id="notes-archive" label="Archive heading" %}
  {% if blog_posts.size > 0 %}
  <div class="filter-bar" role="group" aria-label="Filter blog posts and notes by tag" data-post-filter>
    <span class="filter-label">Filter</span>
    <button class="filter-button is-active" type="button" data-filter="all" aria-pressed="true">All ({{ blog_posts.size }})</button>
    {% assign filter_keys = '' | split: ',' %}
    {% for tag in blog_tags %}
      {% assign key = tag | slugify %}
      {% unless key == empty or filter_keys contains key %}
        <button class="filter-button" type="button" data-filter="{{ key | escape }}" aria-pressed="false">{{ tag | escape }}</button>
        {% assign filter_keys = filter_keys | push: key %}
      {% endunless %}
    {% endfor %}
  </div>
  {% endif %}
  <div class="archive-entries">
  {% for post in blog_posts %}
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
    <p class="empty-state">No blog posts or notes yet. <a href="{{ '/write/' | relative_url }}">Create a new item</a> or <a href="{{ '/resources/' | relative_url }}">browse the Library</a>.</p>
  {% endfor %}
  </div>
  {% if blog_posts.size > 0 %}<p class="empty-state filter-empty" data-filter-empty hidden>No blog posts or notes use that tag.</p>{% endif %}
</section>
