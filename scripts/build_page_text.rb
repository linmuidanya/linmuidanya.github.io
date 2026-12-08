#!/usr/bin/env ruby
require "json"
require "base64"
require_relative "editor_source"
require_relative "site_settings"

root = File.expand_path("..", __dir__)
Dir.chdir(root) do
  File.write("_data/site_settings.json", JSON.generate(SiteSettings.load(root)))
  sources = Dir.glob("page-content/*.md").to_h do |path|
    [File.basename(path, ".md"), path]
  end
  sources["library-guide"] = "resources/README.md"
  index = sources.transform_values do |path|
    source = File.read(path, encoding: "UTF-8")
    { "path" => path, "source" => source, "sha" => EditorSource.blob_sha(source) }
  end
  guide = index.fetch("library-guide")
  guide["source64"] = Base64.strict_encode64(guide.fetch("source"))
  File.write("_data/page_text.json", JSON.generate(index))
  puts "Indexed #{index.size} editable Markdown sources"
end
