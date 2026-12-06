require "date"
require "digest"
require "yaml"

module PostSource
  def self.read(path)
    contents = path.read
    match = contents.match(/\A---\s*\n(.*?)\n---\s*(?:\n|\z)(.*)\z/m)
    raise "#{path} needs YAML front matter" unless match

    metadata = YAML.safe_load(match[1], permitted_classes: [Date, Time], aliases: true) || {}
    [metadata, match[2]]
  end

  def self.slug(raw)
    slug = raw.downcase.gsub(/[^[:alnum:]]+/u, "-").gsub(/\A-|-\z/, "")
    slug.empty? ? "post-#{Digest::SHA1.hexdigest(raw)[0, 8]}" : slug
  end
end
