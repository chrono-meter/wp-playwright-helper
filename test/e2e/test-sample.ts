import { test as base, expect } from '@playwright/test'
// import { extendTestWithFixtures } from '@chrono-meter/wp-playwright-helper/fixtures'
import { extendTestWithFixtures } from '../../src/fixtures'
const test = extendTestWithFixtures(base)


test('should open posts list page', async ({ page, admin }) => {
    await admin.visitAdminPage('edit.php')
})