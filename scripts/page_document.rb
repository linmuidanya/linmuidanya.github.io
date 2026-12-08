require "base64"
require "date"
require "yaml"
require_relative "editor_source"

module PageDocument
  # These were independently saved by the earlier section editor. The full-page
  # editor can therefore recover drafts under their original browser keys.
  LEGACY = {
    "about-page" => %w[about-page edit-home-links],
    "cv" => %w[cv profile-name profile-affiliation profile-bio cv-publications-heading publications cv-talks-heading talks participation teaching],
    "publications" => %w[publications-heading publications],
    "talks" => %w[talks-heading talks talks-links],
    "teaching" => %w[teaching-heading],
    "notes" => %w[notes notes-archive notes-links],
    "collections" => %w[collections standalone-notes-heading],
    "manage" => %w[manage manage-terminal]
  }.freeze

  # Recognize widget markers only on their own line, outside fenced/indented
  # code. Render the entire document in one pass, including cross-section references.
  def self.with_slots(body, sha)
    slots = []
    text = +""
    fence = nil
    body.each_line do |line|
      if fence
        fence = nil if line.match?(/\A {0,3}#{Regexp.escape(fence[0])}{#{fence.length},}[ \t]*\r?\n?\z/)
      elsif (start = line.match(/\A {0,3}(`{3,}|~{3,})/))
        fence = start[1]
      elsif (marker = line.match(/\A {0,3}<!-- widget: ([a-z0-9-]+) -->[ \t]*\r?\n?\z/))
        key = "page-slot-#{sha}-#{slots.size}"
        placeholder = %(<div class="#{key}"></div>)
        slots << { "widget" => marker[1], "key" => key, "placeholder" => placeholder }
        text << "\n#{placeholder}\n\n"
        next
      end
      text << line
    end
    [text, slots]
  end

  def self.read(path)
    source = File.binread(path).force_encoding(Encoding::UTF_8)
    match = source.match(EditorSource::FRONT_MATTER)
    abort "#{path} needs YAML front matter with a title." unless match
    metadata = YAML.safe_load(match[1], permitted_classes: [Date, Time], aliases: true)
    unless metadata.is_a?(Hash) && metadata["title"].is_a?(String) && !metadata["title"].strip.empty?
      abort "#{path} needs a nonempty title."
    end
    id = File.basename(path, ".md")
    sha = EditorSource.blob_sha(source)
    render_source, slots = with_slots(match[2], sha)
    { "path" => path, "title" => metadata.fetch("title"), "metadata" => metadata,
      "source64" => Base64.strict_encode64(source), "sha" => sha,
      "body" => match[2], "render_source" => render_source, "render64" => Base64.strict_encode64(render_source),
      "slots" => slots,
      "legacy_paths" => path == "resources/README.md" ? [path] : LEGACY.fetch(id, [id]).map { |name| "page-content/#{name}.md" } }
  rescue Psych::Exception => error
    abort "#{path}: #{error.message}"
  end
end
