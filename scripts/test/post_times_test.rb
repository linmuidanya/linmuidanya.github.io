require "minitest/autorun"
require_relative "../post_times"

class PostTimesTest < Minitest::Test
  def post(path, fields = {})
    metadata = fields.dup
    PostTimes.apply!(metadata, path, "2026-12-07T02:00:00Z", "2026-12-15T04:00:00Z", "Asia/Shanghai")
    metadata
  end

  def test_an_old_talk_revised_in_december_keeps_its_place_in_july
    talk = post("talk", "event_time" => "2026-07-19", "date_label" => "19–20 July 2026", "modified_time" => "2026-12-16")
    fall = post("course", "term" => "2026 Fall")
    spring = post("course2", "term" => "Spring 2026")
    assert_equal [fall, talk, spring], [talk, spring, fall].sort_by { |item| item.fetch("event_sort_key") }
    assert_equal "19–20 July 2026", talk.fetch("event_label")
    assert_equal "2026-07-19", talk.fetch("event_datetime")
    assert_equal "2026-12-16", talk.fetch("modified_datetime")
    assert_equal "2026 Fall", fall.fetch("event_label")
    assert_nil fall.fetch("event_datetime")
  end

  def test_timed_events_sort_by_instant_even_across_midnight_in_shanghai
    early = post("early", "event_time" => "2026-07-18T23:59:59.9+08:00")
    late = post("late", "event_time" => "2026-07-18T16:00:00Z")
    equivalent = post("late", "event_time" => "2026-07-19T00:00:00")
    assert_equal [late, early], [early, late].sort_by { |item| item.fetch("event_sort_key") }
    assert_equal late.fetch("event_sort_key"), equivalent.fetch("event_sort_key")
    assert_equal late.fetch("event_datetime"), equivalent.fetch("event_datetime")
  end

  def test_legacy_event_and_original_publication_fallback
    legacy = post("legacy", "event_date" => "2025-04-03")
    plain = post("plain")
    assert_equal "2025-04-03", legacy.fetch("event_datetime")
    assert_equal "2026-12-07", plain.fetch("event_datetime")
    assert_equal "2026-12-15", plain.fetch("modified_datetime")
  end

  def test_an_impossible_explicit_date_identifies_the_file_and_field
    error = assert_raises(ArgumentError) { post("record.md", "event_time" => "2025-02-29") }
    assert_includes error.message, "record.md"
    assert_includes error.message, "event_time"
  end
end
