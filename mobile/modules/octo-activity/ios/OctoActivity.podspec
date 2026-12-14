Pod::Spec.new do |s|
  s.name           = 'OctoActivity'
  s.version        = '1.0.0'
  s.summary        = 'Live Activities of the sessions followed on the iPhone'
  s.description    = 'Shows the state of a followed Octo session on the Lock Screen and in the Dynamic Island'
  s.author         = 'OctoAI'
  s.homepage       = 'https://octo.marujo.dev'
  s.platforms      = {
    :ios => '16.4'
  }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift,hpp,cpp}"
  s.exclude_files = "Tests/"
end
