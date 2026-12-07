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
require_relative "editor_source"
require_relative "post_source"

ROOT = Pathname.new(__dir__).parent
SOURCE_DIR = ROOT.join("resources", "posts")
POSTS_DIR = ROOT.join("_posts")
TERM_MONTH = { "winter" => "01", "spring" => "03", "summer" => "06", "fall" => "09", "autumn" => "09" }.freeze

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

def academic_date(metadata, created_at)
  return Date.iso8601(metadata["event_date"].to_s).iso8601 if metadata["event_date"]

  words = metadata["term"].to_s.downcase.split(/[\s-]+/).sort
  year, season = words
  if words.size == 2 && year.match?(/\A\d{4}\z/) && TERM_MONTH.key?(season)
    return "#{year}-#{TERM_MONTH[season]}-01"
  end
  created_at[0, 10]
rescue Date::Error
  created_at[0, 10]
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
  metadata["academic_sort_key"] = "#{academic_date(metadata, created_at)}/#{source.basename}"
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
