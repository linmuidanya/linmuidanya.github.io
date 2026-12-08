#!/usr/bin/env ruby
require "json"
require_relative "page_document"
require_relative "site_settings"

root = File.expand_path("..", __dir__)
Dir.chdir(root) do
  File.write("_data/site_settings.json", JSON.generate(SiteSettings.load(root)))
  index = Dir.glob("page-content/*.md").to_h do |path|
    [File.basename(path, ".md"), PageDocument.read(path)]
  end
  index["library-guide"] = PageDocument.read("resources/README.md")
  File.write("_data/page_text.json", JSON.generate(index))
  puts "Indexed #{index.size} editable Markdown sources"
end
