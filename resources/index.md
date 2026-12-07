---
layout: default
title: Library
description: All published writing and uploaded files.
permalink: /resources/
---
<section class="shell page-intro">
  {% include page-block.html id="library" %}
  <nav class="section-links" aria-label="Browse the library">
    <a href="{{ '/tags/' | relative_url }}">Tag index</a>
    <a href="{{ '/gallery/' | relative_url }}">Image gallery</a>
  </nav>
</section>

{% assign categories = 'documents,images,markdown,source' | split: ',' %}
{% assign category_names = 'Documents,Images,Markdown files,Source files' | split: ',' %}
{% assign total = site.posts.size | plus: site.resource_previews.size %}
<section class="shell resource-library" data-resource-filter-root>
  <div class="resource-library-toolbar">
    <p class="resource-count" data-resource-count role="status">{{ total }} {% if total == 1 %}item{% else %}items{% endif %}</p>
    <div class="resource-library-actions">
      <a class="resource-write-link" href="{{ '/write/' | relative_url }}">Create new item</a>
      <a class="resource-write-link" href="{{ '/upload/' | relative_url }}">Upload files</a>
    </div>
  </div>
  {% if total > 0 %}
  <div class="resource-filters">
    <div class="filter-bar" data-resource-filter role="group" aria-label="Filter by type">
      <button class="filter-button is-active" type="button" data-resource-filter-value="all" aria-pressed="true">All</button>
      <button class="filter-button" type="button" data-resource-filter-value="posts" aria-pressed="false"{% if site.posts.size == 0 %} hidden{% endif %}>Posts</button>
      {% for category in categories %}
        <button class="filter-button" type="button" data-resource-filter-value="{{ category }}" aria-pressed="false"{% if site.data.resources[category].size == 0 %} hidden{% endif %}>{{ category_names[forloop.index0] }}</button>
      {% endfor %}
    </div>
    <label class="resource-tag-filter" data-resource-tag-control hidden>Tag
      <select data-resource-tag-filter><option value="">All tags</option></select>
    </label>
  </div>
  {% endif %}

  <div class="resource-catalogue">
    {% for item in site.data.resources.pinned %}
      {% include resource-card.html item=item category=item.category %}
    {% endfor %}
    {% assign event_posts = site.posts | sort: 'event_sort_key' %}
    {% for post in event_posts %}
      {% include resource-card.html item=post category="posts" link=post.url %}
    {% endfor %}
    {% for category in categories %}
      {% for item in site.data.resources[category] %}
        {% unless item.pinned %}{% include resource-card.html item=item category=category %}{% endunless %}
      {% endfor %}
    {% endfor %}
  </div>
  {% if total == 0 %}
  <p class="empty-state">No items have been published yet.</p>
  {% else %}
  <p class="empty-state" data-resource-filter-empty hidden>No items match these filters.</p>
  {% endif %}
</section>
