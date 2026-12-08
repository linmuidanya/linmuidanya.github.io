require "minitest/autorun"
require "tmpdir"
require "fileutils"
require_relative "../site_settings"

class SiteHomepageTest < Minitest::Test
  def test_legacy_default_both_choices_and_invalid_settings
    Dir.mktmpdir do |root|
      FileUtils.mkdir_p(File.join(root, "_data"))
      File.write(File.join(root, SiteSettings::LABELS_PATH), "{}\n")
      File.write(File.join(root, SiteSettings::NAV_PATH), "[]\n")
      old = "title: My site\ndescription: Notes\n"
      File.write(File.join(root, SiteSettings::BLOG_PATH), old)
      assert_equal "about", SiteSettings.load(root).fetch("blog").fetch("homepage")
      %w[cv about].each do |selection|
        edited = old + "homepage: #{selection}\n"
        model = SiteSettings.load(root, SiteSettings::BLOG_PATH => edited)
        assert_equal selection, model.fetch("blog").fetch("homepage")
        assert_equal "My site", model.fetch("blog").fetch("title")
        assert_equal edited, model.fetch("sources").fetch(SiteSettings::BLOG_PATH).fetch("text")
      end
      error = assert_raises(ArgumentError) { SiteSettings.load(root, SiteSettings::BLOG_PATH => old + "homepage: /private/\n") }
      assert_includes error.message, "homepage"
      assert_equal old, File.read(File.join(root, SiteSettings::BLOG_PATH))
    end
  end
end
