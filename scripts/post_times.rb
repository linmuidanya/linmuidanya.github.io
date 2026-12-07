require "date"
require "time"

module PostTimes
  # The season anchor is only used for ordering. A term has no exact public date.
  TERM_MONTH = { "winter" => 1, "spring" => 3, "summer" => 6, "fall" => 9, "autumn" => 9 }.freeze
  ISO_DATE = /\A(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?\s*(Z|[+-]\d{2}:?\d{2})?)?\z/i
  Moment = Struct.new(:instant, :label, :datetime)

  def self.describe(instant, clock:)
    local = instant.getlocal
    day = local.strftime("%d %B %Y")
    return Moment.new(local, day, local.strftime("%Y-%m-%d")) unless clock

    digits = local.strftime("%N").sub(/0+\z/, "")
    clock_text = local.strftime("%H:%M")
    clock_text += local.strftime(":%S") if local.sec != 0 || !digits.empty?
    clock_text += ".#{digits}" unless digits.empty?
    Moment.new(local, "#{day}, #{clock_text} #{local.strftime('%:z')}", local.iso8601(digits.length))
  end

  def self.parse(value)
    match = ISO_DATE.match(value.to_s.strip)
    return unless match
    year, month, day, hour, minute, second = match.captures.first(6).map { |part| part.to_i }
    return unless year.positive? && Date.valid_date?(year, month, day, Date::GREGORIAN)
    return if hour > 23 || minute > 59 || second > 59

    zone = match[8]
    return if zone && zone != "Z" && (zone[1, 2].to_i > 23 || zone[-2, 2].to_i > 59)
    seconds = second + match[7].to_s.to_r
    instant = if zone
      Time.new(year, month, day, hour, minute, seconds, zone.upcase)
    else
      Time.local(year, month, day, hour, minute, seconds)
    end
    # A local wall clock inside a daylight-saving gap does not identify an instant.
    return if !zone && [instant.year, instant.month, instant.day, instant.hour, instant.min, instant.sec] != [year, month, day, hour, minute, second]
    describe(instant, clock: !match[4].nil?)
  rescue ArgumentError, RangeError
    nil
  end

  def self.explicit(metadata, key, path)
    value = metadata[key]
    return if value.nil? || value.to_s.strip.empty?
    parse(value) || raise(ArgumentError, "#{path}: #{key} must be an ISO date or timestamp (e.g. 2026-07-19 or 2026-07-19T09:30:00+08:00)")
  end

  def self.term(value)
    words = value.to_s.downcase.strip.split(/[\s-]+/).sort
    year, season = words
    if words.size == 2 && year.match?(/\A\d{4}\z/) && TERM_MONTH.key?(season)
      Moment.new(Time.local(year.to_i, TERM_MONTH.fetch(season), 1), value.to_s.strip, nil)
    end
  end

  def self.apply!(metadata, path, created_at, updated_at, timezone)
    previous_zone = ENV["TZ"]
    ENV["TZ"] = timezone
    created = describe(Time.iso8601(created_at), clock: false)
    updated = describe(Time.iso8601(updated_at), clock: false)
    event = explicit(metadata, "event_time", path) || parse(metadata["event_date"]) || term(metadata["term"]) || created
    modified = explicit(metadata, "modified_time", path) || updated
    custom_label = metadata["date_label"].to_s.strip
    metadata["event_label"] = custom_label.empty? ? event.label : custom_label
    metadata["event_datetime"] = event.datetime
    metadata["modified_label"] = modified.label
    metadata["modified_datetime"] = modified.datetime
    metadata["default_created_label"] = created.label
    metadata["default_modified_label"] = updated.label
    # Ascending keys give newest first and deterministic ties across all lists.
    event_key = [-(event.instant.to_r * 1_000_000_000).to_i, path]
    metadata["event_sort_key"] = event_key
    part = Integer(metadata["series_order"].to_s, exception: false)
    metadata["series_sort_key"] = [part ? 0 : 1, part || 0, *event_key]
    metadata["modified_atom"] = modified.instant.getutc.iso8601(9)
  ensure
    ENV["TZ"] = previous_zone
  end
end
