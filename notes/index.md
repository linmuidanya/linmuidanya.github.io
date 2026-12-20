---
layout: default
page_id: notes
description: Notes on mathematics, programming, and formal methods.
permalink: /notes/
---
{% capture widget %}
{% assign blog_posts = '' | split: ',' %}
{% assign blog_tags = '' | split: ',' %}
{% for post in site.posts %}
  {% capture is_blog %}{% include is-blog-post.html post=post %}{% endcapture %}
  {% if is_blog == 'yes' %}
    {% assign blog_posts = blog_posts | push: post %}
    {% assign blog_tags = blog_tags | concat: post.tags %}
  {% endif %}
{% endfor %}
{% assign blog_posts = blog_posts | sort: 'event_sort_key' %}
{% assign blog_tags = blog_tags | uniq | sort_natural %}
<section class="writing-archive folio-archive" data-post-filter-root>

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
  <ul class="archive-entries post-list">
  {% for post in blog_posts %}
    {% capture tag_values %}{% for tag in post.tags %}{{ tag | slugify }} {% endfor %}{% endcapture %}
    <li class="folio-list-item" data-post-card data-tags="{{ tag_values | strip }}">
      <h2><a class="post-title" href="{{ post.url | relative_url }}">{{ post.title | escape }}</a></h2>
      <p class="post-description">{{ post.description | default: post.excerpt | strip_html | truncate: 160 | escape }}</p>
      <p class="post-meta">
        {% include event-time.html post=post %}
        <span>{{ post.type | default: "Note" | escape }}{% if post.term and post.term != post.event_label %} · {{ post.term | escape }}{% endif %}</span>
        {% if post.reading_time %}<span>{{ post.reading_time | escape }}</span>{% endif %}
      </p>
      <p class="post-tags">
        {% for tag in post.tags %}<a href="{{ '/tags/' | relative_url }}#{{ tag | slugify }}">#{{ tag | escape }}</a>{% endfor %}
        {% include comments.html post=post link=true %}
      </p>
    </li>
  {% else %}
    <li class="empty-state">No blog posts or notes yet. <a href="{{ '/write/' | relative_url }}">Create a new item</a> or <a href="{{ '/resources/' | relative_url }}">browse the Library</a>.</li>
  {% endfor %}
  </ul>
  {% if blog_posts.size > 0 %}<p class="empty-state filter-empty" data-filter-empty hidden>No blog posts or notes use that tag.</p>{% endif %}
</section>
{% endcapture %}
<div class="shell page-intro folio-notes">
  {% include page-document.html id="notes" widget_one_key="blog-archive" widget_one=widget %}
</div>
