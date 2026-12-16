import importlib.util
import pathlib
import unittest

spec = importlib.util.spec_from_file_location('photos', pathlib.Path(__file__).with_name('sync-photos.py'))
photos = importlib.util.module_from_spec(spec)
spec.loader.exec_module(photos)

class PhotoIndexTests(unittest.TestCase):
    def test_row_associates_photo_and_detail_with_full_vin(self):
        parser = photos.AuctionParser()
        parser.feed('<tr><td><img data-zoom="//file3.autolookout.net/a/57713_01.jpg" src="//file3.autolookout.net/thumb/57713_01.jpg"></td><td>1C4AJWAG7DL591898</td><td><a href="/components/vehicle/detail/57713">View</a></td></tr>')
        self.assertEqual(parser.rows[0]['vin'], '1C4AJWAG7DL591898')
        self.assertEqual(parser.rows[0]['source'], photos.ORIGIN + '/components/vehicle/detail/57713')
        self.assertEqual(photos.unique_photos(parser.rows[0]['images']), ['https://file3.autolookout.net/a/57713_01.jpg'])
    def test_retains_all_exposed_gallery_photos_and_rejects_unrelated_images(self):
        parser = photos.AuctionParser()
        parser.feed('<img src="/logo.png"><img src="//file3.autolookout.net/a/01.jpg"><a href="//file3.autolookout.net/a/02.jpg">Photo 2</a>')
        self.assertEqual(len(parser.images), 2)
        self.assertIsNone(photos.photo_url('javascript:alert(1)'))
        self.assertIsNone(photos.photo_url('https://example.com/logo.jpg'))

if __name__ == '__main__':
    unittest.main()
