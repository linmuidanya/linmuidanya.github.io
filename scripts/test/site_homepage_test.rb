require "minitest/autorun"
require "tmpdir"
require "fileutils"
require_relative "../site_settings"

class SiteHomepageTest < Minitest::Test
  def test_old_homepage_choice_is_absent_from_settings_and_its_source_is_preserved
    Dir.mktmpdir do |root|
      FileUtils.mkdir_p(File.join(root, "_data"))
      File.write(File.join(root, SiteSettings::LABELS_PATH), "{}\n")
      File.write(File.join(root, SiteSettings::NAV_PATH), "[]\n")
      old = "title: My site\ndescription: Notes\n"
      File.write(File.join(root, SiteSettings::BLOG_PATH), old)
      refute SiteSettings.load(root).fetch("blog").key?("homepage")
      %w[cv about].each do |selection|
        edited = old + "homepage: #{selection} # former selection\ncustom: 1\n"
        model = SiteSettings.load(root, SiteSettings::BLOG_PATH => edited)
        refute model.fetch("blog").key?("homepage")
        assert_equal 1, model.fetch("blog").fetch("custom")
        assert_equal "My site", model.fetch("blog").fetch("title")
        source = model.fetch("sources").fetch(SiteSettings::BLOG_PATH)
        assert_equal edited, source.fetch("text")
        assert_equal EditorSource.blob_sha(edited), source.fetch("sha")
      end
      assert_equal old, File.read(File.join(root, SiteSettings::BLOG_PATH))
    end
  end
end
