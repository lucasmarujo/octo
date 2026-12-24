require 'json'
require 'xcodeproj'

project = Xcodeproj::Project.open(ARGV[0])
profiles = JSON.parse(File.read(ARGV[1]))
app = JSON.parse(File.read(File.join(ENV['GITHUB_WORKSPACE'], 'mobile/app.json')))['expo']

project.targets.each do |target|
  target.build_configurations.each do |config|
    settings = config.build_settings
    id = settings['PRODUCT_BUNDLE_IDENTIFIER'].to_s.delete('"')
    profile = profiles[id] or abort "No profile for #{target.name} (#{id})"
    settings['CODE_SIGN_STYLE'] = 'Manual'
    settings['DEVELOPMENT_TEAM'] = app['ios']['appleTeamId']
    settings['PROVISIONING_PROFILE_SPECIFIER'] = profile
    settings.keys.grep(/\ACODE_SIGN_IDENTITY/).each { |key| settings.delete(key) }
    settings['CODE_SIGN_IDENTITY'] = 'Apple Distribution'
    settings['MARKETING_VERSION'] = app['version']
    settings['CURRENT_PROJECT_VERSION'] = ENV['BUILD_NUMBER']
    puts "#{target.name} #{config.name}: #{id} -> #{profile}"
  end
end
project.save
