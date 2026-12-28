Pod::Spec.new do |spec|
  spec.name = 'MoosiacPurchases'
  spec.version = '1.0.0'
  spec.summary = 'RevenueCat App Store bridge for Moosiac on macOS'
  spec.homepage = 'https://moosiac.com'
  spec.license = { :type => 'Proprietary' }
  spec.authors = 'Sudobility'
  spec.source = { :path => '.' }
  spec.platform = :osx, '14.0'
  spec.source_files = 'MoosiacPurchases.mm'
  spec.dependency 'React-Core'
  spec.dependency 'RevenueCat', '5.89.0'
  spec.pod_target_xcconfig = {
    'HEADER_SEARCH_PATHS' => '$(inherited) "${PODS_CONFIGURATION_BUILD_DIR}/RevenueCat/Swift Compatibility Header"'
  }
end
