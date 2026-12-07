#!/usr/bin/env ruby

# Generate the resource catalogue and preview pages from resources/*.
require "date"
require "base64"
require "digest"
require "fileutils"
require "pathname"
require "yaml"
require "uri"
require_relative "editor_source"

ROOT = Pathname.new(__dir__).parent
DATA_FILE = ROOT.join("_data", "resources.yml")
PREVIEWS_DIR = ROOT.join("_resource_previews")

CATEGORIES = {
  "documents" => {
    directory: ROOT.join("resources", "documents"),
    autodata: true,
    extensions: %w[.pdf .doc .docx .ppt .pptx .txt]
  },
  "images" => {
    directory: ROOT.join("resources", "images"),
    autodata: true,
    extensions: %w[.png .jpg .jpeg .gif .webp .avif .svg]
  },
  "markdown" => {
    directory: ROOT.join("resources", "markdown"),
    standalone: true
  },
  "source" => {
    directory: ROOT.join("resources", "source"),
    autodata: true,
    extensions: nil
  }
}.freeze

TEXT_EXTENSIONS = %w[
  .c .cc .cpp .css .csv .h .hpp .html .java .js .json .lean .lua .m .md
  .hs .lhs .php .py .r .rb .rs .scala .sh .sql .swift .tex .toml .ts .txt .xml .yaml .yml
].freeze

def read_markdown(path)
  contents = path.read(encoding: "bom|utf-8").scrub
  match = contents.match(/\A---\s*\n(.*?)\n---\s*(?:\n|\z)(.*)\z/m)
  return [{}, contents] unless match

  metadata = YAML.safe_load(match[1], permitted_classes: [Date, Time], aliases: true) || {}
  [metadata.is_a?(Hash) ? metadata : {}, match[2]]
rescue Psych::Exception => error
  warn "Could not read #{path}: #{error.message.lines.first.strip}"
  [{}, contents]
end

def display_title(stem)
  stem.tr("-_", "  ").split.map(&:capitalize).join(" ")
end

def format_size(bytes)
  units = ["B", "KB", "MB", "GB"]
  value = bytes.to_f
  unit = 0
  while value >= 1024 && unit < units.length - 1
    value /= 1024
    unit += 1
  end
  unit.zero? ? "#{value.to_i} #{units[unit]}" : format("%.1f %s", value, units[unit])
end

def slugify(value)
  slug = value.downcase.gsub(/[^[:alnum:]]+/u, "-").gsub(/\A-|\z/, "")
  slug.empty? ? Digest::SHA1.hexdigest(value)[0, 10] : slug
end

def attachment_for(directory, stem, extensions)
  exact = directory.join(stem)
  return exact if exact.file?

  candidates = directory.children.select { |path| path.basename.to_s.start_with?("#{stem}.") && path.file? }
  candidates.select! { |path| extensions.include?(File.extname(path).downcase) } if extensions
  candidates.reject { |path| File.extname(path).downcase == ".md" }.sort.first
end

def preview_kind(path, category)
  extension = path.extname.downcase
  return "markdown" if category == "markdown"
  return "pdf" if extension == ".pdf"
  return "image" if CATEGORIES["images"][:extensions].include?(extension)
  return "source" if TEXT_EXTENSIONS.include?(extension)

  "download"
end

FileUtils.rm_rf(PREVIEWS_DIR)
FileUtils.mkdir_p(PREVIEWS_DIR)

catalogue = {}

CATEGORIES.each do |name, config|
  directory = config[:directory]
  entries = []

  if directory.directory?
    files = []
    claimed = {}
    exact_sidecars = {}
    Dir[directory.join("*.md").to_s].sort.each do |sidecar_name|
      sidecar = Pathname.new(sidecar_name)
      next if sidecar.basename.to_s.start_with?("_")

      # In-page file details name the exact attachment, including its extension.
      # Keep it in the original catalogue order so adding details preserves its URL.
      basename = sidecar.basename(".md").to_s
      exact_attachment = directory.join(basename)
      if config[:autodata] && exact_attachment.file? && read_markdown(sidecar).first["attachment"] == basename
        exact_sidecars[exact_attachment] = sidecar
        next
      end

      stem = basename.sub(/\.pdf\z/i, "")
      attachment = if config[:standalone]
        sidecar
      elsif exact_attachment.file?
        exact_attachment
      else
        attachment_for(directory, stem, config[:extensions])
      end

      unless attachment
        warn "Skipping #{sidecar.relative_path_from(ROOT)}: matching file not found"
        next
      end

      files << [attachment, sidecar, stem]
      claimed[attachment] = true
    end

    if config[:autodata]
      # Source sidecars can describe any attachment. Only known text formats
      # are listed on their own, and Markdown in this folder holds metadata.
      auto_extensions = config[:extensions] || (TEXT_EXTENSIONS - [".md"])
      directory.children.sort.each do |attachment|
        next unless attachment.file? && (exact_sidecars.key?(attachment) || auto_extensions.include?(attachment.extname.downcase))
        next if attachment.basename.to_s.start_with?(".", "_") || claimed[attachment]

        files << [attachment, exact_sidecars[attachment], attachment.basename(attachment.extname).to_s]
      end
    end

    used_previews = {}
    files.each do |attachment, sidecar, stem|
      metadata, body = sidecar ? read_markdown(sidecar) : [{}, ""]
      relative_path = attachment.relative_path_from(ROOT).to_s
      source_path = (sidecar || attachment).relative_path_from(ROOT).to_s
      kind = preview_kind(attachment, name)
      title = metadata["title"].is_a?(String) ? metadata["title"] : display_title(stem)
      preview_name = "#{name}-#{slugify(stem)}"
      if used_previews[preview_name]
        preview_name = "#{preview_name}-#{Digest::SHA1.hexdigest(relative_path)[0, 10]}"
      end
      used_previews[preview_name] = true
      preview_path = "/resources/preview/#{preview_name}/"
      raw_path = "/" + relative_path.split("/").map { |part| URI.encode_www_form_component(part).tr("+", " ").gsub(" ", "%20") }.join("/")

      entry = {
        "title" => title,
        "description" => metadata["description"].is_a?(String) ? metadata["description"] : "",
        "type" => metadata["type"].is_a?(String) ? metadata["type"] : attachment.extname.delete(".").upcase,
        "kind" => kind,
        "category" => name,
        "path" => raw_path,
        "size" => format_size(attachment.size),
        "preview_path" => preview_path
      }
      tags = Array(metadata["tags"]).select { |tag| tag.is_a?(String) && !tag.strip.empty? }
      entry["tags"] = tags unless tags.empty?
      entry["pinned"] = true if metadata["pinned"] == true || metadata["pinned"].to_s.downcase == "true"
      if entry["pinned"]
        entry["pin_weight"] = Integer(metadata.fetch("pin_weight", 100), exception: false) || 100
      end
      entries << entry

      bytes = sidecar&.binread
      editor_sha = bytes && EditorSource.blob_sha(bytes)
      deletion_files = []
      unless attachment.symlink? || sidecar&.symlink?
        if sidecar == attachment
          deletion_files << { "role" => "markdown", "path" => source_path, "baseSha" => editor_sha }
        else
          deletion_files << { "role" => "attachment", "path" => relative_path, "baseSha" => EditorSource.file_blob_sha(attachment) }
          deletion_files << { "role" => "metadata", "path" => source_path, "baseSha" => editor_sha } if sidecar
        end
      end
      preview_metadata = entry.merge(
        "layout" => "resource",
        "resource_body" => body,
        "permalink" => preview_path,
        "file_path" => raw_path,
        "source_path" => source_path,
        "editor_path" => sidecar ? source_path : "#{relative_path}.md",
        "editor_content" => bytes && Base64.strict_encode64(bytes),
        "editor_base_sha" => editor_sha,
        "deletion_files" => deletion_files
      )
      unless sidecar
        fields = { "title" => title, "type" => entry["type"], "tags" => [], "attachment" => attachment.basename.to_s }
        preview_metadata["editor_initial"] = Base64.strict_encode64("#{YAML.dump(fields)}---\n\n")
      end
      # Keep uploaded Markdown out of the Liquid template. The layout escapes it
      # for the static page, then the reader renders it with the site’s sanitizer.
      PREVIEWS_DIR.join("#{preview_name}.md").write("#{YAML.dump(preview_metadata)}---\n")
    end
  end

  catalogue[name] = entries
end

catalogue["pinned"] = catalogue.values.flatten.select { |entry| entry["pinned"] }
  .sort_by { |entry| [entry["pin_weight"], entry["title"].downcase] }

DATA_FILE.write(
  "# Generated by scripts/build_resources.rb. Edit files in resources/ instead.\n" +
  YAML.dump(catalogue)
)
puts "Built #{CATEGORIES.keys.sum { |name| catalogue[name].length }} resources and preview pages"
