// Decode with Chromium. Keep supported bitmaps intact, including animated frames.
async function prepareImage(file) {
  const limit = 32*1024*1024
  if (!file.size || file.size>limit) throw new RangeError()
  const ext = file.name.split('.').pop().toLowerCase()
  const url = URL.createObjectURL(ext==='svg' ? file.slice(0,file.size,'image/svg+xml') : file)
  try {
    const image = new Image()
    image.src = url
    await image.decode()
    const {naturalWidth:w,naturalHeight:h} = image
    if (!w || !h) throw new Error('Missing image dimensions')
    if (w*h > 64000000) throw new RangeError()
    if (['jpg','jpeg','jfif','png','apng','webp','gif','avif'].includes(ext))
      return new Uint8Array(await file.arrayBuffer())

    // Render SVG as an image, never as an interactive document.
    const canvas = document.createElement('canvas')
    const scale = ext==='svg' ? 2048/Math.max(w,h) : Math.min(1,3840/Math.max(w,h))
    canvas.width = Math.max(1,Math.round(w*scale))
    canvas.height = Math.max(1,Math.round(h*scale))
    canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
    const blob = await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
    if (!blob || blob.size>limit) throw new RangeError()
    return new Uint8Array(await blob.arrayBuffer())
  } finally {
    URL.revokeObjectURL(url)
  }
}
