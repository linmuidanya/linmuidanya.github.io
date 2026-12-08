require "date"
require "json"
require "open3"
require "uri"
require "yaml"
require_relative "editor_source"

module SiteSettings
  BLOG_PATH = "_data/blog.yml"
  NAV_PATH = "_data/navigation.yml"
  LABELS_PATH = "_data/homepage.yml"
  PATHS = [BLOG_PATH, NAV_PATH].freeze
  DEFAULTS = {
    "title" => "Mathematical Notes",
    "description" => "",
    "homepage" => "about",
    "manage_label" => "Manage site",
    "github_label" => "GitHub",
    "hide_menu_label" => "Hide menu",
    "show_menu_label" => "Show menu"
  }.freeze

  def self.source(root, path)
    file = File.join(root, path)
    raise ArgumentError, "#{path} must be a regular file." if File.symlink?(file) || !File.file?(file)
    File.binread(file).force_encoding(Encoding::UTF_8)
  end

  def self.parse(text, path)
    raise ArgumentError, "#{path} must contain UTF-8 text." unless text.is_a?(String) && text.valid_encoding?
    YAML.safe_load(text, permitted_classes: [Date, Time], aliases: false)
  rescue Psych::Exception => error
    raise ArgumentError, "#{path}: #{error.message.lines.first.strip}"
  end

  def self.nonblank?(value)
    value.is_a?(String) && !value.strip.empty?
  end

  def self.safe_url?(url)
    return false unless nonblank?(url)
    return false if url.match?(/[\\[:space:][:cntrl:]\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/)
    return !url.start_with?("//") if url.start_with?("/")
    authority = url[%r{\Ahttps://([^/?#]+)}i, 1]
    return false if !authority || authority.include?("@")
    ascii_authority = URI::DEFAULT_PARSER.escape(authority, /[^\x00-\x7f]/)
    uri = URI.parse("https://#{ascii_authority}")
    !uri.host.to_s.empty? && uri.port.between?(0, 65_535)
  rescue URI::InvalidURIError, ArgumentError
    false
  end

  def self.revision(root)
    recorded = File.join(root, "_data/content_revision.json")
    return JSON.parse(File.read(recorded)) if File.file?(recorded)

    head, status = Open3.capture2e("git", "-C", root.to_s, "rev-parse", "--verify", "HEAD")
    head.strip if status.success? && head.strip.match?(/\A[0-9a-f]{40}\z/)
  rescue Errno::ENOENT
    nil
  end

  def self.load(root, overrides = {})
    unless overrides.is_a?(Hash) && (overrides.keys - PATHS).empty?
      raise ArgumentError, "Choose only the blog and navigation settings files."
    end
    texts = PATHS.to_h { |path| [path, overrides.fetch(path) { source(root, path) }] }
    blog = parse(texts.fetch(BLOG_PATH), BLOG_PATH)
    navigation = parse(texts.fetch(NAV_PATH), NAV_PATH)
    labels = parse(source(root, LABELS_PATH), LABELS_PATH)
    raise ArgumentError, "#{BLOG_PATH} must be a mapping." unless blog.is_a?(Hash)
    raise ArgumentError, "#{LABELS_PATH} must be a mapping." unless labels.is_a?(Hash)
    raise ArgumentError, "#{NAV_PATH} must contain a list of menu items." unless navigation.is_a?(Array)

    blog = DEFAULTS.merge(blog)
    DEFAULTS.each_key do |key|
      value = blog.fetch(key)
      next if key == "description" ? value.is_a?(String) : nonblank?(value)
      raise ArgumentError, "#{BLOG_PATH} needs text for #{key}."
    end
    unless %w[about cv].include?(blog["homepage"])
      raise ArgumentError, "#{BLOG_PATH} homepage must be about or cv."
    end
    navigation.each_with_index do |row, index|
      field = "#{NAV_PATH}, menu item #{index + 1}"
      raise ArgumentError, "#{field} must be a mapping." unless row.is_a?(Hash)
      if row.key?("label") && !row["label"].nil? && !row["label"].is_a?(String)
        raise ArgumentError, "#{field} needs a text label."
      end
      unless nonblank?(row["label"]) || nonblank?(labels[row["label_key"]])
        raise ArgumentError, "#{field} needs a label or an existing label_key."
      end
      unless safe_url?(row["url"])
        raise ArgumentError, "#{field} needs a site path starting with one slash or an HTTPS URL without credentials."
      end
      if row.key?("sections") && !(row["sections"].is_a?(Array) && row["sections"].all? { |section| nonblank?(section) })
        raise ArgumentError, "#{field} sections must be a list of text values."
      end
    end
    sources = texts.transform_values { |text| { "text" => text, "sha" => EditorSource.blob_sha(text) } }
    { "revision" => revision(root), "blog" => blog, "navigation" => navigation, "labels" => labels, "sources" => sources }
  end
end

if $PROGRAM_NAME == __FILE__
  begin
    unless ARGV.empty? || ARGV == ["--check-stdin"]
      abort "Usage: ruby scripts/site_settings.rb [--check-stdin]"
    end
    changes = ARGV.empty? ? {} : JSON.parse(STDIN.read)
    puts JSON.generate(SiteSettings.load(File.expand_path("..", __dir__), changes))
  rescue ArgumentError, JSON::JSONError, SystemCallError => error
    abort error.message
  end
end
