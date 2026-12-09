function normalizeAvatarFile(file, uid) {
  if (!file || typeof file !== 'object' ||
    typeof file.url !== 'string' || !/^cloud:\/\//i.test(file.url) || file.url.length > 1024 ||
    typeof file.name !== 'string' || !file.name.startsWith(`mahjong-avatars/${uid}/`) || file.name.length > 240 ||
    !file.url.split(/[?#]/)[0].endsWith(`/${file.name}`) ||
    !['jpg', 'jpeg', 'png', 'webp'].includes(file.extname)) {
    throw Object.assign(new Error('头像文件无效'), { code: 'INVALID_AVATAR' })
  }
  return { url: file.url, name: file.name, extname: file.extname }
}

module.exports = { normalizeAvatarFile }
