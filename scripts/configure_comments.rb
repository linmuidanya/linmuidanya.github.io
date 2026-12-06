#!/usr/bin/env ruby
# Discover the same public IDs as the Giscus configurator in the build checkout.
require "json"
require "net/http"
require "uri"
require "yaml"

path = File.expand_path("../_data/comments.yml", __dir__)
config = YAML.safe_load_file(path)
exit unless config["enabled"]
exit if %w[repo_id category_id].all? { |key| !config[key].to_s.empty? }

uri = URI("https://giscus.app/api/discussions/categories")
uri.query = URI.encode_www_form(repo: config.fetch("repo"))
response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: 8, read_timeout: 15) do |http|
  http.get(uri.request_uri)
end
if response.code == "403" && JSON.parse(response.body)["error"].to_s.include?("not installed")
  puts "Posts link to GitHub Discussions. Install Giscus and rerun Deploy site to embed replies."
  exit
end
# On service errors, leave the most recent successful deployment online.
response.value
data = JSON.parse(response.body)
category = data.fetch("categories").find { |item| item["name"] == config.fetch("category") }
unless category
  puts "Comments pending: select or create the #{config.fetch('category')} discussion category, then rebuild."
  exit
end
config["repo_id"] = data.fetch("repositoryId")
config["category_id"] = category.fetch("id")
abort "Giscus returned an empty ID" if [config["repo_id"], config["category_id"]].any? { |id| id.to_s.empty? }
File.write(path, YAML.dump(config))
puts "Comments configured for #{config.fetch('repo')} / #{category.fetch('name')}."
