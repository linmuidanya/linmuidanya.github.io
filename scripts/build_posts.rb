#!/usr/bin/env ruby

# Turn easy-to-name Markdown files in resources/posts/ into dated Jekyll posts.
# Git is the clock: the first commit supplies created_at, the latest commit
# supplies updated_at, and every revision is included in the post metadata.
require "date"
require "base64"
require "fileutils"
require "open3"
require "pathname"
require "time"
require "uri"
require_relative "editor_source"
require_relative "post_source"
require_relative "post_times"

ROOT = Pathname.new(__dir__).parent
SOURCE_DIR = ROOT.join("resources", "posts")
POSTS_DIR = ROOT.join("_posts")
SITE_ZONE = YAML.safe_load_file(ROOT.join("_config.yml")).fetch("timezone", "UTC")

def git_history(path)
  relative = path.relative_path_from(ROOT).to_s
  output, status = Open3.capture2(
    "git", "log", "--follow", "--format=%H%x09%aI%x09%s", "--", relative,
    chdir: ROOT.to_s
  )
  return [] unless status.success?

  output.lines.each_with_object([]) do |line, entries|
    commit, date, message = line.strip.split("\t", 3)
    next if commit.to_s.empty? || date.to_s.empty?

    entries << {
      "commit" => commit,
      "date" => date,
      "message" => message.to_s
    }
  end
end

def timestamp(value, fallback)
  return fallback.iso8601 if value.nil? || value.to_s.empty?
  return Time.utc(value.year, value.month, value.day).iso8601 if value.is_a?(Date) && !value.is_a?(DateTime)

  Time.parse(value.to_s).iso8601
end

def public_source_url(value)
  return unless value.is_a?(String)
  text = value.strip
  return unless text.match?(%r{\Ahttps?://}i) && !text.match?(/[\\\x00-\x20\x7f]/)
  url = URI.parse(URI::DEFAULT_PARSER.escape(text, /[^\x00-\x7f]/))
  url.to_s if url.is_a?(URI::HTTP) && !url.host.to_s.empty? && !url.userinfo && url.port.between?(0, 65_535)
rescue URI::Error, ArgumentError
  nil
end

FileUtils.rm_rf(POSTS_DIR)
FileUtils.mkdir_p(POSTS_DIR)

sources = SOURCE_DIR.directory? ? Dir[SOURCE_DIR.join("*.md").to_s].sort : []
sources.reject! { |name| File.basename(name).start_with?("_") }

sources.each do |source_name|
  source = Pathname.new(source_name)
  metadata, body = PostSource.read(source)
  history = git_history(source)
  fallback = source.mtime
  created_at = timestamp(metadata["created_at"], history.last ? Time.parse(history.last["date"]) : fallback)
  updated_at = timestamp(metadata["updated_at"], history.first ? Time.parse(history.first["date"]) : fallback)
  slug = PostSource.slug(metadata["slug"] || source.basename(".md").to_s)

  metadata.delete("slug")
  metadata["layout"] ||= "post"
  metadata["date"] = created_at
  metadata["created_at"] = created_at
  metadata["updated_at"] = updated_at
  metadata["source_path"] = source.relative_path_from(ROOT).to_s
  PostTimes.apply!(metadata, metadata["source_path"], created_at, updated_at, SITE_ZONE)
  metadata["source_url"] = public_source_url(metadata["source_url"]) if metadata.key?("source_url")
  bytes = source.binread
  metadata["editor_content"] = Base64.strict_encode64(bytes)
  metadata["editor_base_sha"] = EditorSource.blob_sha(bytes)
  metadata["history"] = history

  date_prefix = Time.parse(created_at).strftime("%Y-%m-%d")
  destination = POSTS_DIR.join("#{date_prefix}-#{slug}.md")
  if destination.exist?
    previous_source = PostSource.read(destination).first.fetch("source_path")
    abort "#{source.relative_path_from(ROOT)} and #{previous_source} produce the same dated post URL. Choose a different slug for the new post."
  end
  destination.write("#{YAML.dump(metadata)}---\n\n#{body.lstrip}")
end

puts "Built #{sources.length} blog posts in #{POSTS_DIR.relative_path_from(ROOT)}"
