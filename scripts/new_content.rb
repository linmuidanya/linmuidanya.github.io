#!/usr/bin/env ruby
# Create an editable, tagged Markdown post.
require "fileutils"
require "json"
require "optparse"
require "tempfile"
require "pathname"
require_relative "post_source"

root = File.expand_path("..", __dir__)
list = false
title = nil
tag_lists = []
options = OptionParser.new do |opts|
  opts.banner = "Usage: ruby scripts/new_content.rb SLUG [--title TITLE] [--tags TAG,TAG]"
  opts.on("--tags LIST", "Add comma-separated tags (suggested or custom)") { |value| tag_lists << value }
  opts.on("--list", "List suggested tags") { list = true }
  opts.on("--title TITLE", "Set the post title") { |value| title = value.strip }
  opts.on("-h", "--help", "Show this help") { puts opts; exit }
end
begin
  options.parse!
rescue OptionParser::ParseError => error
  abort "#{error.message}\n#{options}"
end

if list
  puts YAML.safe_load(File.read(File.join(root, "_data/item_tags.yml"), encoding: "UTF-8"))
  exit
end

# Keep previously published two-argument commands usable.
defaults = {}
if ARGV.size == 2
  templates = YAML.safe_load(File.read(File.join(root, "_data/publishing_templates.yml"), encoding: "UTF-8"))
  defaults = templates.fetch(ARGV.shift) { abort options.to_s }
end
abort options.to_s unless ARGV.size == 1
slug = ARGV.first
slug = slug.sub(/\.md\z/i, "")
unless slug.match?(/\A[[:alnum:]]+(?:[-_][[:alnum:]]+)*\z/)
  abort "Use a single filename slug, such as my-first-note."
end
slug = PostSource.slug(slug)
abort "The title cannot be empty." if title == ""

destination = defaults.fetch("destination", "resources/posts")
abort "Unknown content destination." unless %w[resources/posts resources/markdown].include?(destination)
directory = File.join(root, destination)
if destination == "resources/posts"
  existing = Dir.glob(File.join(directory, "*.md")).find do |path|
    next if File.basename(path).start_with?("_")
    metadata, = PostSource.read(Pathname.new(path))
    PostSource.slug(metadata["slug"] || File.basename(path, ".md")) == slug
  end
  abort "The post slug #{slug.inspect} already belongs to #{File.basename(existing)}. Choose another slug." if existing
end
tags = defaults.fetch("tags", [])
unless tag_lists.empty?
  tags = tag_lists.flat_map { |list_value| list_value.split(",") }.map do |tag|
    tag.gsub(/\A[[:space:]]+|[[:space:]]+\z/u, "").downcase.unicode_normalize(:nfc)
  end.reject(&:empty?).uniq
end
metadata = {
  "title" => title || defaults.fetch("title", slug.tr("-", " ").capitalize),
  "description" => defaults.fetch("description", ""),
  "type" => defaults.fetch("type", "Note"),
  "tags" => tags
}
metadata["category"] = defaults["category"] if defaults["category"]
if destination == "resources/posts"
  metadata["time"] = ""
  metadata["place"] = ""
end
# One JSON-quoted YAML value per line also round-trips through the browser writer.
header = metadata.map { |key, value| "#{key}: #{JSON.generate(value)}" }
markdown = ["---", *header, "---", "", defaults.fetch("body", "").rstrip, ""].join("\n")
relative_path = File.join(destination, "#{slug}.md")

begin
  FileUtils.mkdir_p(directory)
  Tempfile.create([".new-content-", ".tmp"], directory, encoding: "UTF-8") do |draft|
    draft.write(markdown)
    draft.close
    # Publish the finished draft atomically only if the target does not exist.
    File.link(draft.path, File.join(root, relative_path))
  end
rescue Errno::EEXIST
  abort "#{relative_path} already exists. Choose a different slug."
end
puts relative_path
