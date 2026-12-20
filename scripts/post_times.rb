require "date"
require "time"

module PostTimes
  # Semester records use the first day of their starting month.
  TERM_MONTH = { "winter" => 1, "spring" => 3, "summer" => 6, "fall" => 9, "autumn" => 9 }.freeze
  ISO_DATE = /\A(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::(\d{2})(\.\d{1,9})?)?\s*(Z|[+-]\d{2}:?\d{2})?)?\z/i
  Moment = Struct.new(:instant, :label, :datetime, :end_datetime)

  def self.describe(instant, clock:)
    local = instant.getlocal
    day = local.strftime("%b %d, %Y")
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

  def self.event_time(value, path, field:)
    text = value.to_s.strip
    return if text.empty?
    return parse(text) || invalid_event!(path, field) unless text.include?("/")

    endpoints = /\A(\d{4}-\d{2}-\d{2})\/(\d{4}-\d{2}-\d{2})\z/.match(text)
    invalid_event!(path, field) unless endpoints
    start_day, end_day = endpoints.captures.map { |day| parse(day) }
    invalid_event!(path, field) unless start_day && end_day && end_day.instant >= start_day.instant
    return start_day if start_day.datetime == end_day.datetime

    first = start_day.instant
    last = end_day.instant
    label = if first.year != last.year
      "#{start_day.label} – #{end_day.label}"
    elsif first.month != last.month
      "#{first.strftime('%b %d')} – #{end_day.label}"
    else
      "#{first.strftime('%b %d')}–#{last.strftime('%d, %Y')}"
    end
    Moment.new(first, label, start_day.datetime, end_day.datetime)
  end

  def self.invalid_event!(path, field)
    raise ArgumentError, "#{path}: #{field} must be an ISO date, a timestamp, or an inclusive date range such as 2026-07-19/2026-07-20"
  end

  def self.term(value)
    words = value.to_s.downcase.strip.split(/[\s-]+/).sort
    year, season = words
    if words.size == 2 && year.match?(/\A\d{4}\z/) && year.to_i.positive? && TERM_MONTH.key?(season)
      describe(Time.local(year.to_i, TERM_MONTH.fetch(season), 1), clock: false)
    end
  end

  def self.apply!(metadata, path, first_commit, last_commit, timezone)
    previous_zone = ENV["TZ"]
    ENV["TZ"] = timezone
    created = describe(Time.iso8601(first_commit), clock: true)
    modified = describe(Time.iso8601(last_commit), clock: true)
    default_event = describe(created.instant, clock: false)
    event_key_name = metadata.key?("time") ? "time" : "event_time"
    event = event_time(metadata[event_key_name], path, field: event_key_name)
    legacy = parse(metadata["event_date"]) unless event
    event ||= legacy || term(metadata["term"]) || default_event
    custom_label = metadata["date_label"].to_s.strip if legacy
    metadata["event_label"] = custom_label.to_s.empty? ? event.label : custom_label
    metadata["event_datetime"] = event.datetime
    metadata["event_end_datetime"] = event.end_datetime
    metadata["created_time"] = created.instant.getutc.iso8601(9)
    metadata["modified_time"] = modified.instant.getutc.iso8601(9)
    metadata["created_label"] = created.label
    metadata["modified_label"] = modified.label
    metadata["created_datetime"] = created.datetime
    metadata["modified_datetime"] = modified.datetime
    metadata["default_created_label"] = default_event.label
    # Ascending keys give newest first and deterministic ties across all lists.
    event_key = [-(event.instant.to_r * 1_000_000_000).to_i, path]
    metadata["event_sort_key"] = event_key
    part = Integer(metadata["series_order"].to_s, exception: false)
    metadata["series_sort_key"] = [part ? 0 : 1, part || 0, *event_key]
  ensure
    ENV["TZ"] = previous_zone
  end
end
