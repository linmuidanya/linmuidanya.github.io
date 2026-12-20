require "minitest/autorun"
require "tmpdir"
require "fileutils"
require "open3"
require "rbconfig"
require "pathname"
require "base64"
require_relative "../post_source"

class BuildPostTimesTest < Minitest::Test
  def run_in(root, *command, env: {})
    output, status = Open3.capture2e(env, *command, chdir: root.to_s)
    assert status.success?, output
  end

  def commit(root, message, author:, committer:)
    run_in(root, "git", "add", "--", "resources/posts")
    env = { "GIT_AUTHOR_NAME" => "Test Author", "GIT_AUTHOR_EMAIL" => "test@example.invalid",
            "GIT_COMMITTER_NAME" => "Test Committer", "GIT_COMMITTER_EMAIL" => "test@example.invalid",
            "GIT_AUTHOR_DATE" => author, "GIT_COMMITTER_DATE" => committer }
    run_in(root, "git", "-c", "commit.gpgSign=false", "commit", "-m", message, env: env)
  end

  def test_git_times_follow_renames_while_legacy_dated_routes_remain_stable
    Dir.mktmpdir do |dir|
      root = Pathname.new(dir)
      scripts = root.join("scripts")
      sources = root.join("resources/posts")
      FileUtils.mkdir_p([scripts, sources])
      %w[build_posts.rb editor_source.rb post_source.rb post_times.rb].each do |name|
        FileUtils.cp(File.join(__dir__, "..", name), scripts)
      end
      root.join("_config.yml").write("timezone: Asia/Shanghai\n")
      old_path = sources.join("original.md")
      old_path.write(<<~MARKDOWN)
        ---
        title: Stable legacy URL
        slug: stable
        created_at: 2010-01-07
        created_time: "3000-01-01"
        modified_time: invalid
        updated_at: invalid
        event_time: "2026-07-19/2026-07-20"
        venue: Original Oak
        ---
        Original text.
      MARKDOWN
      sources.join("ordinary.md").write("---\ntitle: Dated URL\ntime: 2026-07-19T13:55:11.123456789\nevent_time: invalid\nplace: New Place\nvenue: Legacy Place\n---\n    Code at start of post.\n")
      run_in(root, "git", "init", "-q")
      commit(root, "Initial fixtures", author: "2024-10-01T03:00:00Z", committer: "2024-10-02T04:00:00Z")
      new_path = sources.join("renamed.md")
      old_path.rename(new_path)
      new_path.open("a") { |file| file.puts "One new line." }
      commit(root, "Rename and revise", author: "2025-05-01T01:00:00Z", committer: "2025-05-02T02:00:00Z")
      run_in(root, RbConfig.ruby, "scripts/build_posts.rb")

      assert_equal %w[2010-01-07-stable.md 2024-10-01-ordinary.md], root.join("_posts").children.map { |p| p.basename.to_s }.sort
      ordinary, body = PostSource.read(root.join("_posts/2024-10-01-ordinary.md"))
      assert_equal "    Code at start of post.\n", body
      assert_equal "Jul 19, 2026, 13:55:11.123456789 +08:00", ordinary.fetch("event_label")
      assert_equal "New Place", ordinary.fetch("place")
      metadata, = PostSource.read(root.join("_posts/2010-01-07-stable.md"))
      assert_equal "2010-01-07T00:00:00Z", metadata.fetch("date")
      assert_equal "2024-10-02T04:00:00.000000000Z", metadata.fetch("created_time")
      assert_equal "2025-05-02T02:00:00.000000000Z", metadata.fetch("modified_time")
      assert_equal "Jul 19–20, 2026", metadata.fetch("event_label")
      assert_equal "Original Oak", metadata.fetch("place")
      assert_equal new_path.binread, Base64.strict_decode64(metadata.fetch("editor_content"))
      assert_equal %w[2025-05-02 2024-10-02], metadata.fetch("history").map { |h| h.fetch("date").slice(0, 10) }
    end
  end
end
