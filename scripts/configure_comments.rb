#!/usr/bin/env ruby
# Discover the same public IDs as the Giscus configurator in the build checkout.
require "json"
require "net/http"
require "uri"
require "yaml"

path = File.expand_path("../_data/comments.yml", __dir__)
config = YAML.safe_load_file(path)
exit unless config["enabled"]
targets = [config, config.fetch("feedback")]
exit if !config["repo_id"].to_s.empty? && targets.all? { |target| !target["category_id"].to_s.empty? }

uri = URI("https://giscus.app/api/discussions/categories")
uri.query = URI.encode_www_form(repo: config.fetch("repo"))
response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 8, read_timeout: 15) do |http|
  http.get(uri.request_uri)
end
if response.code == "403" && JSON.parse(response.body)["error"].to_s.include?("not installed")
  puts "Comment forms are unavailable. Install Giscus for this repository to resolve its public identifiers."
  exit
end
# On service errors, leave the most recent successful deployment online.
response.value
data = JSON.parse(response.body)
categories = data.fetch("categories").to_h { |item| [item.fetch("name"), item.fetch("id")] }
config["repo_id"] = data.fetch("repositoryId")
abort "Giscus returned an empty repository ID" if config["repo_id"].to_s.empty?
targets.each do |target|
  name = target.fetch("category")
  id = categories[name]
  target["category_id"] = id.to_s
  puts "Comment forms for #{name} are unavailable: category missing." if id.to_s.empty?
end
File.write(path, YAML.dump(config))
puts "Resolved Giscus identifiers for #{config.fetch('repo')}."
