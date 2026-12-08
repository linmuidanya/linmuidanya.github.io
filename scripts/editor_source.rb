require "digest"

module EditorSource
  FRONT_MATTER = /\A\uFEFF?---[ \t]*\r?\n(.*?)^---[ \t]*(?:\r?\n|\z)(.*)\z/m

  def self.blob_sha(bytes)
    Digest::SHA1.hexdigest("blob #{bytes.bytesize}\0".b + bytes.b)
  end

  # Hash uploads in chunks so large PDFs do not have to fit in memory.
  def self.file_blob_sha(path)
    File.open(path, "rb") do |file|
      digest = Digest::SHA1.new
      digest << "blob #{file.stat.size}\0"
      buffer = +"".b
      digest << buffer while file.read(65_536, buffer)
      digest.hexdigest
    end
  end
end
