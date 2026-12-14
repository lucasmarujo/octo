Pod::Spec.new do |s|
  s.name           = 'OctoWatch'
  s.version        = '1.0.0'
  s.summary        = 'Link between the Octo app and Octo on the Apple Watch'
  s.description    = 'Sends what the watch shows and receives what it asks through WatchConnectivity'
  s.author         = 'OctoAI'
  s.homepage       = 'https://octo.marujo.dev'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'
  s.frameworks = 'WatchConnectivity'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
  s.exclude_files = "Tests/"
end
