// Public UI configuration only. Password and token secrets belong in cloud config.
export default {
  debug: false,
  isAdmin: false,
  loginTypes: ['username'],
  agreements: {
    serviceUrl: '/pages/account/terms?type=service',
    privacyUrl: '/pages/account/terms?type=privacy',
    scope: ['register', 'login'],
  },
  appid: {},
  setPasswordAfterLogin: false,
}
