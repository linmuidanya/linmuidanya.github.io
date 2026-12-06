#!/usr/bin/env ruby
# Create an editable Markdown source from the same template used by /write/.
require "fileutils"
require "json"
require "optparse"
require "tempfile"
require "pathname"
require_relative "post_source"

root = File.expand_path("..", __dir__)
templates = YAML.safe_load(File.read(File.join(root, "_data/publishing_templates.yml"), encoding: "UTF-8"))
list = false
title = nil
options = OptionParser.new do |opts|
  opts.banner = "Usage: ruby scripts/new_content.rb TEMPLATE SLUG [--title TITLE]"
  opts.on("--list", "List the available templates and their destinations") { list = true }
  opts.on("--title TITLE", "Set the title instead of using the template default") { |value| title = value.strip }
  opts.on("-h", "--help", "Show this help") { puts opts; exit }
end
begin
  options.parse!
rescue OptionParser::ParseError => error
  abort "#{error.message}\n#{options}"
end

if list
  templates.each { |id, entry| puts "#{id}\t#{entry.fetch('label')}\t#{entry.fetch('destination')}/" }
  exit
end
abort options.to_s unless ARGV.size == 2
id, slug = ARGV
template = templates[id] || abort("Unknown template #{id.inspect}. Run with --list to see the available templates.")
slug = slug.sub(/\.md\z/i, "")
unless slug.match?(/\A[[:alnum:]]+(?:[-_][[:alnum:]]+)*\z/)
  abort "Use a single filename slug, such as my-first-note."
end
slug = PostSource.slug(slug)
abort "The title cannot be empty." if title == ""

destination = template.fetch("destination")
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
metadata = {
  "title" => title || template.fetch("title"),
  "description" => template.fetch("description"),
  "type" => template.fetch("type"),
  "tags" => template.fetch("tags")
}
metadata["category"] = template["category"] if template["category"]
# One JSON-quoted YAML value per line also round-trips through the browser writer.
header = metadata.map { |key, value| "#{key}: #{JSON.generate(value)}" }
markdown = ["---", *header, "---", "", template.fetch("body").rstrip, ""].join("\n")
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
