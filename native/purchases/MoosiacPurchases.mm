#import <Foundation/Foundation.h>
#import <React/RCTBridgeModule.h>
#import "RevenueCat-Swift.h"

@interface MoosiacPurchases : NSObject <RCTBridgeModule>
@end

@implementation MoosiacPurchases
RCT_EXPORT_MODULE(MoosiacPurchases)

+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }

RCT_EXPORT_METHOD(configure:(NSDictionary *)options
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  NSString *key = options[@"apiKey"];
  if (![key isKindOfClass:[NSString class]] || key.length == 0) {
    reject(@"store_unconfigured", @"The App Store is not configured.", nil);
    return;
  }
  if (![RCPurchases isConfigured]) [RCPurchases configureWithAPIKey:key];
  resolve(nil);
}

RCT_EXPORT_METHOD(logIn:(NSString *)userID
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  [[RCPurchases sharedPurchases] logIn:userID completion:^(RCCustomerInfo *info, BOOL created, NSError *error) {
    if (error) reject(@"store_login", error.localizedDescription, error);
    else resolve(nil);
  }];
}

RCT_EXPORT_METHOD(logOut:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  [[RCPurchases sharedPurchases] logOutWithCompletion:^(RCCustomerInfo *info, NSError *error) {
    if (error) reject(@"store_logout", error.localizedDescription, error);
    else resolve(nil);
  }];
}

RCT_EXPORT_METHOD(getOfferings:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  [[RCPurchases sharedPurchases] getOfferingsWithCompletion:^(RCOfferings *offerings, NSError *error) {
    if (error) {
      reject(@"store_offerings", error.localizedDescription, error);
      return;
    }
    NSMutableDictionary *all = [NSMutableDictionary dictionary];
    [offerings.all enumerateKeysAndObjectsUsingBlock:^(NSString *key, RCOffering *offering, BOOL *stop) {
      NSMutableArray *packages = [NSMutableArray array];
      for (RCPackage *package in offering.availablePackages) {
        RCStoreProduct *product = package.storeProduct;
        [packages addObject:@{
          @"identifier": package.identifier,
          @"offeringIdentifier": offering.identifier,
          @"product": @{
            @"identifier": product.productIdentifier,
            @"title": product.localizedTitle,
            @"description": product.localizedDescription,
            @"price": product.price,
            @"priceString": product.localizedPriceString,
            @"currencyCode": product.currencyCode ?: @"",
          },
        }];
      }
      all[key] = @{@"identifier": offering.identifier,
                   @"metadata": offering.metadata,
                   @"availablePackages": packages};
    }];
    resolve(@{@"all": all});
  }];
}

RCT_EXPORT_METHOD(purchasePackage:(NSDictionary *)selected
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject)
{
  [[RCPurchases sharedPurchases] getOfferingsWithCompletion:^(RCOfferings *offerings, NSError *error) {
    if (error) {
      reject(@"store_offerings", error.localizedDescription, error);
      return;
    }
    RCOffering *offering = offerings.all[selected[@"offeringIdentifier"]];
    for (RCPackage *package in offering.availablePackages) {
      if (![package.identifier isEqualToString:selected[@"identifier"]] ||
          ![package.storeProduct.productIdentifier isEqualToString:selected[@"product"][@"identifier"]]) continue;
      [[RCPurchases sharedPurchases] purchasePackage:package withCompletion:^(
          RCStoreTransaction *transaction, RCCustomerInfo *info, NSError *purchaseError, BOOL cancelled) {
        if (cancelled) reject(@"purchase_cancelled", @"Purchase cancelled.", nil);
        else if (purchaseError) reject(@"store_purchase", purchaseError.localizedDescription, purchaseError);
        else if (!transaction) reject(@"purchase_pending", @"The App Store has not confirmed the transaction yet.", nil);
        else resolve(@{@"productIdentifier": transaction.productIdentifier,
                       @"transaction": @{@"transactionIdentifier": transaction.transactionIdentifier}});
      }];
      return;
    }
    reject(@"package_unavailable", @"This credit package is no longer available.", nil);
  }];
}

@end
