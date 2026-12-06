#!/usr/bin/env ruby

# Stage one validated selection in the workflow's disposable checkout.
require "date"
require "json"
require "open3"
require "rbconfig"
require "uri"
require "yaml"

Dir.chdir(File.expand_path("..", __dir__))

def git(*args)
  output, status = Open3.capture2("git", "--literal-pathspecs", *args)
  abort "Git could not verify the checkout." unless status.success?
  output
end

def metadata(file)
  File.open(file) do |io|
    abort "Missing generated front matter." unless io.gets&.chomp == "---"
    yaml = io.each_line.take_while { |line| line.chomp != "---" }.join
    YAML.safe_load(yaml, permitted_classes: [Date, Time], aliases: true)
  end
end

begin
  selection = JSON.parse(ENV.fetch("CONTENT_SELECTION", ""))
rescue JSON::ParserError
  abort "Paste the complete JSON selection from Manage site."
end
unless selection.is_a?(Hash) && selection.keys.sort == %w[paths revision] &&
       selection["revision"].is_a?(String) && selection["revision"].match?(/\A[0-9a-f]{40}\z/)
  abort "The selection needs a site revision and a list of paths."
end

paths = selection["paths"]
unless paths.is_a?(Array) && !paths.empty? && paths.all? { |path| path.is_a?(String) } &&
       paths.uniq == paths
  abort "Select at least one item and include each file once."
end

revision = selection.fetch("revision")
unless git("rev-parse", "HEAD").strip == revision &&
       git("ls-remote", "--exit-code", "origin", "refs/heads/main").split.first == revision
  abort "The site changed. Refresh Manage site and review your selection again."
end

abort "Start from a clean checkout." unless git("status", "--porcelain").empty?

# Reuse the Pages generators so uncommon filenames and paired sidecars resolve
# to exactly the same files that appear on the published management page.
%w[build_posts.rb build_resources.rb].each do |script|
  abort "Could not rebuild the published catalogue." unless system(RbConfig.ruby, "scripts/#{script}")
end
groups = Dir["_posts/*.md"].map { |file| metadata(file) }
  .reject { |post| post["published"] == false }
  .map { |post| [post.fetch("source_path")] }
Dir["_resource_previews/*.md"].each do |preview|
  resource = metadata(preview)
  attachment = URI::DEFAULT_PARSER.unescape(resource.fetch("file_path").delete_prefix("/"))
  groups << [attachment, resource.fetch("source_path")].uniq
end

regular_files = git("ls-tree", "-r", "-z", "--full-tree", revision, "--", "resources")
  .split("\0").filter_map do |record|
    info, path = record.split("\t", 2)
    path if %w[100644 100755].include?(info.split.first)
  end

unless (paths - groups.flatten).empty? && (paths - regular_files).empty? &&
       paths.all? { |path| path.match?(%r{\Aresources/(?:posts|markdown|documents|images|source)/[^/._][^/]*\z}) }
  abort "The selection contains a file outside the published catalogue."
end

groups.each do |group|
  next if (group & paths).empty? || (group - paths).empty?
  abort "A resource and its metadata must be selected together. Refresh Manage site and review the selection."
end

# Git parses literal paths, including brackets, question marks and spaces. The
# workflow commits only the staged removals and pushes without force.
git("rm", "--quiet", "--", *paths)
puts "Staged #{paths.size} selected files."
