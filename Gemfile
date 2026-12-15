source "https://rubygems.org"

# Same Jekyll + plugin versions that GitHub Pages uses to build the live site.
gem "github-pages", group: :jekyll_plugins
gem "webrick"          # needed for `jekyll serve` on Ruby 3+

group :test do
  gem "html-proofer", "~> 5.0"   # link checker used by the CI workflow
end
