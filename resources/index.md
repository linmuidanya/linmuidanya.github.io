---
layout: default
title: Library
description: A shelf of documents, examples, and source files.
permalink: /resources/
---
<section class="shell page-intro">
  {% include page-block.html id="library" %}
  <nav class="section-links" aria-label="Browse the library">
    <a href="{{ '/tags/' | relative_url }}">Tag index</a>
    <a href="{{ '/gallery/' | relative_url }}">Image gallery</a>
  </nav>
</section>

<section class="shell resource-library" data-resource-filter-root>
  <div class="resource-library-toolbar">
    <div class="resource-library-actions">
      <p class="filter-label">Browse by type</p>
      <a class="resource-write-link" href="{{ '/upload/' | relative_url }}">Upload files <span aria-hidden="true">↑</span></a>
      <a class="resource-write-link" href="{{ '/write/' | relative_url }}">Create new item <span aria-hidden="true">→</span></a>
    </div>
    <div class="filter-bar" data-resource-filter aria-label="Filter resources by type">
      <button class="filter-button is-active" type="button" data-resource-filter-value="all" aria-pressed="true">All</button>
      <button class="filter-button" type="button" data-resource-filter-value="documents" aria-pressed="false">Documents</button>
      <button class="filter-button" type="button" data-resource-filter-value="images" aria-pressed="false">Images</button>
      <button class="filter-button" type="button" data-resource-filter-value="markdown" aria-pressed="false">Markdown</button>
      <button class="filter-button" type="button" data-resource-filter-value="source" aria-pressed="false">Source</button>
    </div>
  </div>

  {% if site.data.resources.pinned.size > 0 %}
    <section class="pinned-resources" data-pinned-resources aria-labelledby="pinned-resources-title">
      <div class="resource-section-heading">
        <h2 id="pinned-resources-title">Pinned resources</h2>
      </div>
      <div class="resource-grid">
        {% for item in site.data.resources.pinned %}{% include resource-card.html item=item category=item.category %}{% endfor %}
      </div>
    </section>
  {% endif %}

  <div class="resource-grid resource-grid-all" aria-label="All resources">
    {% assign event_posts = site.posts | sort: 'event_sort_key' %}
    {% for post in event_posts %}
      {% for tag in post.tags %}
        {% assign normalized_tag = tag | strip | downcase %}
        {% if normalized_tag == 'library' %}
          {% include resource-card.html item=post category="markdown" link=post.url %}
          {% break %}
        {% endif %}
      {% endfor %}
    {% endfor %}
    {% for item in site.data.resources.documents %}{% unless item.pinned %}{% include resource-card.html item=item category="documents" %}{% endunless %}{% endfor %}
    {% for item in site.data.resources.images %}{% unless item.pinned %}{% include resource-card.html item=item category="images" %}{% endunless %}{% endfor %}
    {% for item in site.data.resources.markdown %}{% unless item.pinned %}{% include resource-card.html item=item category="markdown" %}{% endunless %}{% endfor %}
    {% for item in site.data.resources.source %}{% unless item.pinned %}{% include resource-card.html item=item category="source" %}{% endunless %}{% endfor %}
  </div>
  <p class="empty-state resource-filter-empty" data-resource-filter-empty hidden>No resources use that filter yet.</p>
</section>
