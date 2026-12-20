require "minitest/autorun"
require_relative "../post_times"

class PostTimesTest < Minitest::Test
  def post(path, fields = {})
    metadata = fields.dup
    PostTimes.apply!(metadata, path, "2026-12-07T02:00:00Z", "2026-12-15T04:00:01Z", "Asia/Shanghai")
    metadata
  end

  def test_an_old_talk_revised_in_december_keeps_its_place_in_july
    talk = post("talk", "event_time" => "2026-07-19/2026-07-20", "date_label" => "old date label")
    fall = post("course", "term" => "2026 Fall")
    spring = post("course2", "term" => "Spring 2026")
    assert_equal [fall, talk, spring], [talk, spring, fall].sort_by { |item| item.fetch("event_sort_key") }
    assert_equal "Jul 19–20, 2026", talk.fetch("event_label")
    assert_equal "2026-07-19", talk.fetch("event_datetime")
    assert_equal "2026-07-20", talk.fetch("event_end_datetime")
    assert_equal "Sep 01, 2026", fall.fetch("event_label")
    assert_equal "2026-09-01", fall.fetch("event_datetime")
    assert_equal "Mar 01, 2026", spring.fetch("event_label")
  end

  def test_day_ranges_share_start_sort_key_and_collapse_equal_endpoints
    {
      "2026-12-02/2026-12-02" => "Dec 02, 2026",
      "2026-07-31/2026-08-01" => "Jul 31 – Aug 01, 2026",
      "2026-12-31/2027-01-01" => "Dec 31, 2026 – Jan 01, 2027"
    }.each do |value, label|
      range = post("record", "event_time" => value)
      start = post("record", "event_time" => value.split("/").first)
      assert_equal label, range.fetch("event_label")
      assert_equal start.fetch("event_sort_key"), range.fetch("event_sort_key")
    end
    assert_nil post("record", "event_time" => "2026-12-02/2026-12-02").fetch("event_end_datetime")
  end

  def test_timed_events_sort_by_instant_even_across_midnight_in_shanghai
    early = post("early", "event_time" => "2026-07-18T23:59:59.9+08:00")
    late = post("late", "event_time" => "2026-07-18T16:00:00Z")
    equivalent = post("late", "event_time" => "2026-07-19T00:00:00")
    assert_equal [late, early], [early, late].sort_by { |item| item.fetch("event_sort_key") }
    assert_equal late.fetch("event_sort_key"), equivalent.fetch("event_sort_key")
    assert_equal late.fetch("event_datetime"), equivalent.fetch("event_datetime")
    assert_equal "Jul 18, 2026, 23:59:59.9 +08:00", early.fetch("event_label")
    assert_equal "Jul 19, 2026, 00:00 +08:00", late.fetch("event_label")
  end

  def test_legacy_custom_label_only_applies_with_valid_legacy_date
    legacy = { "event_date" => "2025-04-03", "date_label" => "April workshop", "term" => "2026 Fall" }
    assert_equal "April workshop", post("legacy", legacy).fetch("event_label")
    assert_equal "2025-04-03", post("legacy", legacy).fetch("event_datetime")
    assert_equal "Apr 04, 2025", post("explicit", legacy.merge("event_time" => "2025-04-04")).fetch("event_label")
    assert_equal "Sep 01, 2026", post("term", legacy.merge("event_date" => "unknown")).fetch("event_label")
    assert_equal "Dec 07, 2026", post("empty", "date_label" => "obsolete label").fetch("event_label")
  end

  def test_canonical_time_overrides_legacy_event_time
    assert_equal "Jul 19–20, 2026", post("record", "time" => "2026-07-19/2026-07-20", "event_time" => "invalid").fetch("event_label")
    assert_equal "Dec 07, 2026", post("record", "time" => "", "event_time" => "2026-07-01").fetch("event_label")
    error = assert_raises(ArgumentError) { post("record", "time" => "invalid", "event_time" => "2026-07-01") }
    assert_match(/: time must be/, error.message)
  end

  def test_git_controls_both_automatic_times_and_is_last_event_fallback
    record = post("auto", "created_time" => "invalid", "modified_time" => "1901-01-01", "updated_at" => "tomorrow")
    assert_equal "2026-12-07", record.fetch("event_datetime")
    assert_equal "2026-12-07T02:00:00.000000000Z", record.fetch("created_time")
    assert_equal "2026-12-15T04:00:01.000000000Z", record.fetch("modified_time")
    assert_equal "Dec 07, 2026, 10:00 +08:00", record.fetch("created_label")
    assert_equal "Dec 15, 2026, 12:00:01 +08:00", record.fetch("modified_label")
    assert_equal "2026-12-15T12:00:01+08:00", record.fetch("modified_datetime")
  end

  def test_invalid_dates_and_ranges_identify_the_source
    %w[2025-02-29 2026-07-20/2026-07-19 2026-07-19/2026-13-20 2026-07-19T10:00/2026-07-20 2026-01-01/ 2026-01-01/2026-02-01/2026-03-01 1988-04-17T02:30].each do |value|
      error = assert_raises(ArgumentError) { post("record.md", "event_time" => value) }
      assert_includes error.message, "record.md"
      assert_includes error.message, "event_time"
    end
  end
end
