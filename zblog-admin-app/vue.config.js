const { dirname } = require('node:path')

// uni-app's Vue loader exports fields supplied by its bundled template compiler.
require('module-alias').addAlias(
  '@vue/component-compiler-utils',
  dirname(require.resolve('@dcloudio/vue-cli-plugin-uni/packages/@vue/component-compiler-utils/package.json'))
)

module.exports = {}
