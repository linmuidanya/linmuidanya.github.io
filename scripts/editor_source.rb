require "digest"

module EditorSource
  def self.blob_sha(bytes)
    Digest::SHA1.hexdigest("blob #{bytes.bytesize}\0".b + bytes.b)
  end
end
