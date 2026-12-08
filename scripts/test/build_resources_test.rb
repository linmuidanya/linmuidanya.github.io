require "base64"
require "fileutils"
require "minitest/autorun"
require "open3"
require "pathname"
require "rbconfig"
require "tmpdir"
require "yaml"

class BuildResourcesTest < Minitest::Test
  def test_uploaded_markdown_stays_data_in_generated_jekyll_pages
    Dir.mktmpdir do |dir|
      root = Pathname.new(dir)
      %w[scripts _data resources/markdown].each { |path| root.join(path).mkpath }
      %w[build_resources.rb editor_source.rb].each do |name|
        FileUtils.cp(File.expand_path("../#{name}", __dir__), root.join("scripts", name))
      end

      body = "    indented first block\n\n## Schedule\n\nExample: `{{ site.title }}`.\n"
      source = "\uFEFF---\r\ntitle: My note\ntags: [mathematics]\n---\n#{body}"
      root.join("resources/markdown/note.md").write(source)
      root.join("resources/markdown/reading.md").write("---\n- a sequence\n---\nOrdinary text.\n")
      output, status = Open3.capture2e(RbConfig.ruby, "scripts/build_resources.rb", chdir: dir)
      assert status.success?, output

      generated = root.join("_resource_previews/markdown-note.md").read
      header, liquid_body = generated.delete_prefix("---\n").split(/^---\s*$/, 2)
      metadata = YAML.safe_load(header)
      assert_empty liquid_body.strip
      assert_equal body, metadata.fetch("resource_body")
      assert_equal source.b, Base64.strict_decode64(metadata.fetch("editor_content"))
      assert_equal "/resources/preview/markdown-note/", metadata.fetch("permalink")
      assert_equal ["mathematics"], metadata.fetch("tags")
      assert root.join("_resource_previews/markdown-reading.md").file?
    end
  end
end
