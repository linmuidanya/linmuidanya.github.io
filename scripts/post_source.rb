require "date"
require "digest"
require "yaml"
require_relative "editor_source"

module PostSource
  def self.read(path)
    contents = path.read
    match = contents.match(EditorSource::FRONT_MATTER)
    raise "#{path} needs YAML front matter" unless match

    yaml = match[1]
    metadata = YAML.safe_load(yaml, permitted_classes: [Date, Time], aliases: true) || {}
    # Psych resolves a bare timestamp without retaining whether the author supplied
    # a zone. Preserve its written value so site-local timestamps work identically
    # with or without YAML quotes.
    temporal_keys = %w[time event_time event_date].select { |key| metadata[key].is_a?(Time) }
    unless temporal_keys.empty?
      YAML.parse(yaml).root.children.each_slice(2) do |key, value|
        if temporal_keys.include?(key.value) && value.is_a?(Psych::Nodes::Scalar)
          metadata[key.value] = value.value
        end
      end
    end
    [metadata, match[2]]
  end

  def self.slug(raw)
    slug = raw.downcase.gsub(/[^[:alnum:]]+/u, "-").gsub(/\A-|-\z/, "")
    slug.empty? ? "post-#{Digest::SHA1.hexdigest(raw)[0, 8]}" : slug
  end
end
