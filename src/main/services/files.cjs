const fs = require('node:fs/promises')
const path = require('node:path')
const key = file => path.resolve(file).toLowerCase()
const read = file => fs.readFile(file,'utf8').catch(() => '')
const entries = dir => fs.readdir(dir,{withFileTypes:true}).catch(() => [])
module.exports = {key,read,entries}
